export type ToolClient = {
    get(path: string, query?: Record<string, string | undefined | null>): Promise<unknown>;
    post(path: string, body?: unknown): Promise<unknown>;
    patch(path: string, body?: unknown): Promise<unknown>;
    put(path: string, body?: unknown): Promise<unknown>;
    delete(path: string): Promise<unknown>;
};
export type ToolDef = {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    handler: (client: ToolClient, args: Record<string, unknown>) => Promise<unknown>;
};
export declare const tools: ToolDef[];
