import * as Models from "@server/models/index";
import * as lsps from "vscode-languageserver/node";

export class VariableNode extends Models.Node
{
    public Type: string;
    public Value: string;

    public constructor(name: string, detail: string, range: lsps.Range, selectionRange: lsps.Range, kind: lsps.CompletionItemKind, symbolKind: lsps.SymbolKind, value: string, type?: string, location?: lsps.Location, documentation: string = "")
    {
        super(name, detail, range, selectionRange, kind, symbolKind, location, documentation);

        this.Value = value;
        this.Type = type !== undefined ? type : this.evaluateType(value);
    }

    private evaluateType(value: string): string
    {
        // TODO: Infer

        return "Any";
    }
}
