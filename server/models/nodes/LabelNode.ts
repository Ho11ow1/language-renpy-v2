import * as Models from "@server/models/index";
import * as lsps from "vscode-languageserver/node";

export class LabelNode extends Models.Node
{
    public Menus: Models.MenuNode[] = [];
    public LocalLabels: Models.LabelNode[] = [];

    public addMenu(menu: Models.MenuNode): void
    {
        this.Menus.push(menu);
    }

    public addLocalLabel(label: Models.LabelNode): void
    {
        this.LocalLabels.push(label);
    }

    public override toDocumentSymbol(): lsps.DocumentSymbol
    {
        const symbol = super.toDocumentSymbol();

        if (this.Menus.length > 0)
        {
            symbol.children?.push(...this.Menus.map((menu): lsps.DocumentSymbol => menu.toDocumentSymbol()));
        }
        if (this.LocalLabels.length > 0)
        {
            symbol.children?.push(...this.LocalLabels.map((label): lsps.DocumentSymbol => label.toDocumentSymbol()));
        }

        return symbol;
    }
}
