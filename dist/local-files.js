import { readFile, stat } from "node:fs/promises";
import { basename } from "node:path";
/**
 * Lecture d'un fichier de l'ordinateur : réservée à ce serveur local, lancé par
 * l'utilisateur sur sa machine. Le serveur distant (meiliot.com/mcp) n'importe
 * pas ce module, sinon `file_path` lirait le disque de Meiliot.
 */
const IMPORT_TOOL = "meiliot_crm_import_prospects";
const MAX_BYTES = 5 * 1024 * 1024;
export function withLocalFiles(tool) {
    if (tool.name !== IMPORT_TOOL)
        return tool;
    const properties = tool.inputSchema.properties;
    return {
        ...tool,
        description: `${tool.description} Or pass file_path, a .csv or .xlsx file on this computer.`,
        inputSchema: {
            ...tool.inputSchema,
            properties: {
                ...properties,
                file_path: { type: "string", description: "Local .csv or .xlsx path" },
            },
        },
        handler: async (client, args) => {
            const { file_path: filePath, ...rest } = args;
            if (typeof filePath !== "string" || !filePath)
                return tool.handler(client, rest);
            const extension = /\.(csv|xlsx)$/i.exec(filePath)?.[1].toLowerCase();
            if (!extension)
                throw new Error("file_path must end with .csv or .xlsx");
            if ((await stat(filePath)).size > MAX_BYTES)
                throw new Error("File is larger than 5 MB");
            const file = await readFile(filePath);
            return tool.handler(client, {
                file_name: basename(filePath),
                ...rest,
                ...(extension === "csv"
                    ? { csv: file.toString("utf8") }
                    : { csv: undefined, xlsx_base64: file.toString("base64") }),
            });
        },
    };
}
