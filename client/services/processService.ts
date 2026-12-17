import * as vscode from "vscode";
import * as cp from "child_process";
import * as path from "path";
import * as Config from "@client/config/index";
import * as Utils from "@client/utils/index";

export class ProcessService
{
    private process: cp.ChildProcess | undefined = undefined;
    private exitEmitter: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();
    private outputEmitter: vscode.EventEmitter<string> = new vscode.EventEmitter<string>();

    public readonly onProcessExit: vscode.Event<void> = this.exitEmitter.event;
    public readonly onOutput: vscode.Event<string> = this.outputEmitter.event;

    private readonly _killCommand: NodeJS.Signals = "SIGTERM";

    public Spawn(): void
    {
        if (!Config.WorkspaceConfig.sdkPath || this.process)
        {
            return;
        }

        const root = vscode.workspace.workspaceFolders?.[0].uri.fsPath;
        if (!root)
        {
            return;
        }

        const exe = path.join(Config.WorkspaceConfig.sdkPath, process.platform === "win32" ? "renpy.exe" : "renpy.sh");
        try
        {
            this.process = cp.spawn(exe, [...Config.WorkspaceConfig.debugArgs, root, "run"], { cwd: Config.WorkspaceConfig.sdkPath, stdio: ["ignore", "pipe", "pipe"] });

            this.SetupListeners();
        }
        catch (ex)
        {
            Utils.Logger.logError(`Failed to spawn process | ${ex}`);

            this.process = undefined;
        }
    }

    public async Stop(): Promise<void>
    {
        return new Promise((resolve): void => {
            if (!this.process)
            {
                resolve();

                return;
            }

            const sub = this.onProcessExit((): void => {
                sub.dispose();
                resolve();
            });

            this.process.kill(this._killCommand);
        });
    }

    public async Reload(): Promise<void>
    {
        await this.Stop();
        this.Spawn();
    }

    private OnStart(): void
    {
        Utils.Logger.logMessage("Connection Opened");
    }

    private OnClose(code: number | null, signal: NodeJS.Signals | null): void
    {
        Utils.Logger.logMessage(code !== null ? `Connection closed with code: ${code}` : `Connection closed via signal: ${signal ?? "unknown"}`);

        this.process = undefined;
        this.exitEmitter.fire();
    }

    private OnError(err: Error): void
    {
        Utils.Logger.logError(`Connection ran into an error: ${err.message}`);

        this.process = undefined;
        this.exitEmitter.fire();
    }

    private SetupListeners(): void
    {
        if (!this.process)
        {
            return;
        }

        this.process.once("spawn", (): void => this.OnStart());
        this.process.once("close", (code: number | null, signal: NodeJS.Signals): void => this.OnClose(code, signal));
        this.process.once("error", (err: Error): void => this.OnError(err));

        this.process.stdout!.on("data", (data: Buffer): void => this.outputEmitter.fire(data.toString()));
        this.process.stderr!.on("data", (data: Buffer): void => this.outputEmitter.fire(data.toString()));
    }
}
