import * as vscode from "vscode";
import { DebugProtocol } from "@vscode/debugprotocol";
import * as Services from "@client/services/index";
import * as Utils from "@client/utils/index";
import * as Config from "@client/config/index";

export class DebugAdapterFactory implements vscode.DebugAdapterDescriptorFactory
{
    private static isRunning: boolean = false;

    public createDebugAdapterDescriptor(session: vscode.DebugSession): vscode.ProviderResult<vscode.DebugAdapterDescriptor>
    {
        return Config.WorkspaceConfig.debuggerEnabled ? new vscode.DebugAdapterInlineImplementation(new DebugAdapter()) : undefined;
    }

    public getDisposable(): vscode.Disposable
    {
        return vscode.debug.registerDebugAdapterDescriptorFactory("renpy", this);
    }

    public static getDebugCommandDisposable(): vscode.Disposable
    {
        return vscode.commands.registerCommand("renpy.processRun", (): Promise<void> => this.debugCommandCallback());
    }

    private static async debugCommandCallback(): Promise<void>
    {
        if (!Config.WorkspaceConfig.debuggerEnabled)
        {
            const arg = await vscode.window.showWarningMessage("Ren'Py v2 debugger is disabled.", "Open Settings");
            if (arg === "Open Settings")
            {
                await vscode.commands.executeCommand("workbench.action.openSettings", "renpy.debuggerEnabled");
            }

            return;
        }

        if (this.isRunning || vscode.debug.activeDebugSession?.type === "renpy")
        {
            return;
        }

        this.isRunning = true;

        try
        {
            const success = await vscode.debug.startDebugging(vscode.workspace.workspaceFolders?.[0], {
                type: "renpy",
                request: "launch",
                name: "Ren'Py",
                noDebug: false,
                internalConsoleOptions: "openOnSessionStart"
            });

            if (!success)
            {
                Utils.Logger.logError("Failed to start debugger");
            }
        }
        finally
        {
            this.isRunning = false;
        }
    }
}

export class DebugAdapter implements vscode.DebugAdapter
{
    private readonly _processService = new Services.ProcessService();
    private readonly _messageEmitter = new vscode.EventEmitter<vscode.DebugProtocolMessage>();
    private readonly _exitSub: vscode.Disposable;
    private readonly _outputSub: vscode.Disposable;

    public readonly onDidSendMessage: vscode.Event<vscode.DebugProtocolMessage> = this._messageEmitter.event;

    private seq = 1;
    private terminatedSent = false;
    private suppressExit = false;

    public constructor()
    {
        this._exitSub = this._processService.onProcessExit((): void => {
            if (!this.suppressExit)
            {
                this.sendTerminated();
            }
        });

        this._outputSub = this._processService.onOutput((output: string): void => {
            this.sendEvent("output", {
                category: "stdout",
                output
            });
        });
    }

    public handleMessage(message: DebugProtocol.ProtocolMessage): void
    {
        if (message.type !== "request")
        {
            return;
        }

        const req = message as DebugProtocol.Request;

        switch (req.command)
        {
            case "initialize":
                this.onInitialize(req);
                break;

            case "launch":
                this.onLaunch(req);
                break;

            case "restart":
                this.onRestart(req);
                break;

            case "disconnect":
            case "terminate":
                this.onStop(req);
                break;

            default:
                this.sendResponse(req);
        }
    }

    public dispose(): void
    {
        this._exitSub.dispose();
        this._outputSub.dispose();
    }

    private onInitialize(req: DebugProtocol.Request): void
    {
        this.sendResponse(req, { supportsRestartRequest: true });
        this.sendEvent("initialized");
    }

    private onLaunch(req: DebugProtocol.Request): void
    {
        try
        {
            this._processService.Spawn();

            this.sendResponse(req);
        }
        catch (ex)
        {
            this.sendErrorResponse(req, `Failed to launch Ren'Py: ${ex}`);
        }
    }

    private async onRestart(req: DebugProtocol.Request): Promise<void>
    {
        this.suppressExit = true;

        try
        {
            await this._processService.Reload();
            this.sendResponse(req);
        }
        catch (ex)
        {
            this.sendErrorResponse(req, `Failed to restart Ren'Py: ${ex}`);
        }
        finally
        {
            this.suppressExit = false;
        }
    }

    private async onStop(req: DebugProtocol.Request): Promise<void>
    {
        await this._processService.Stop();

        this.sendResponse(req);
        this.sendTerminated();
    }

    private sendTerminated(): void
    {
        if (this.terminatedSent)
        {
            return;
        }

        this.terminatedSent = true;
        this.sendEvent("terminated");
    }

    private sendResponse(req: DebugProtocol.Request, body: any = {}): void
    {
        this._messageEmitter.fire(this.createResponse(req, body, true));
    }

    private sendErrorResponse(req: DebugProtocol.Request, message: string): void
    {
        this._messageEmitter.fire(this.createResponse(req, message, false));
    }

    private sendEvent(eventName: string, body: any = {}): void
    {
        this._messageEmitter.fire(this.createResponse(eventName, body));
    }

    private createResponse(req: DebugProtocol.Request | string, message: string | any, success: boolean = false): DebugProtocol.Event | DebugProtocol.Response
    {
        if (typeof req === "string")
        {
            return {
                seq: this.seq++,
                type: "event",
                event: req,
                body: message
            };
        }
        else
        {
            if (success)
            {
                return {
                    seq: this.seq++,
                    type: "response",
                    request_seq: req.seq,
                    success: true,
                    command: req.command,
                    body: message
                };
            }
            else
            {
                return {
                    seq: this.seq++,
                    type: "response",
                    request_seq: req.seq,
                    success: false,
                    command: req.command,
                    message
                };
            }
        }
    }
}
