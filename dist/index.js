#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListResourcesRequestSchema, ListToolsRequestSchema, ReadResourceRequestSchema, } from "@modelcontextprotocol/sdk/types.js";
import { createClientFromEnv, MeiliotApiError } from "./client.js";
import { withLocalFiles } from "./local-files.js";
import { tools as remoteTools } from "./tools.js";
const tools = remoteTools.map(withLocalFiles);
function jsonResult(data) {
    return {
        content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
}
function errorResult(err) {
    if (err instanceof MeiliotApiError) {
        return {
            isError: true,
            content: [
                {
                    type: "text",
                    text: JSON.stringify({ status: err.status, body: err.body }, null, 2),
                },
            ],
        };
    }
    const message = err instanceof Error ? err.message : String(err);
    return {
        isError: true,
        content: [{ type: "text", text: message }],
    };
}
async function main() {
    const client = createClientFromEnv();
    const server = new Server({ name: "meiliot-mcp", version: "1.1.0" }, { capabilities: { tools: {}, resources: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
        tools: tools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
        })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
        const tool = tools.find((t) => t.name === request.params.name);
        if (!tool) {
            return errorResult(new Error(`Unknown tool: ${request.params.name}`));
        }
        try {
            const args = (request.params.arguments || {});
            const data = await tool.handler(client, args);
            return jsonResult(data);
        }
        catch (err) {
            return errorResult(err);
        }
    });
    server.setRequestHandler(ListResourcesRequestSchema, async () => ({
        resources: [
            {
                uri: "meiliot://openapi",
                name: "Meiliot Public API OpenAPI",
                mimeType: "application/json",
                description: "OpenAPI snapshot from GET /api/v1/openapi",
            },
            {
                uri: "meiliot://crm/import-template.csv",
                name: "CRM prospects CSV template",
                mimeType: "text/csv",
                description: "Expected CSV columns for meiliot_crm_import_prospects",
            },
            {
                uri: "meiliot://crm/import-template.xlsx",
                name: "CRM prospects XLSX template",
                mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                description: "Expected XLSX columns for meiliot_crm_import_prospects (base64 content)",
            },
        ],
    }));
    server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
        const uri = request.params.uri;
        if (uri === "meiliot://openapi") {
            const data = await client.get("/openapi");
            return {
                contents: [
                    {
                        uri,
                        mimeType: "application/json",
                        text: JSON.stringify(data, null, 2),
                    },
                ],
            };
        }
        const template = /^meiliot:\/\/crm\/import-template\.(csv|xlsx)$/.exec(uri);
        if (template) {
            const format = template[1];
            const data = await client.get("/crm/import-template", { format });
            const content = data?.data?.content ?? "";
            return {
                contents: [
                    {
                        uri,
                        mimeType: format === "csv"
                            ? "text/csv"
                            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        text: format === "xlsx" && content ? `[base64] ${content}` : content,
                    },
                ],
            };
        }
        throw new Error(`Unknown resource: ${uri}`);
    });
    const transport = new StdioServerTransport();
    await server.connect(transport);
}
main().catch((err) => {
    console.error(err);
    process.exit(1);
});
