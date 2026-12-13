/**
 * Identifiant placé dans une adresse. Encodé, et refusé s'il est vide ou s'il
 * remonte dans l'arborescence : « ../products/x » viserait une autre ressource.
 */
function seg(value, name) {
    const text = typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
    if (!text || text === "." || text === ".." || text.length > 200) {
        throw new Error(`Missing or invalid parameter: ${name}`);
    }
    return encodeURIComponent(text);
}
function str(v) {
    return typeof v === "string" && v.length ? v : undefined;
}
function mergedBody(args, nestedKey, omit = []) {
    const nestedRaw = args[nestedKey];
    const nested = nestedRaw && typeof nestedRaw === "object" && !Array.isArray(nestedRaw)
        ? nestedRaw
        : {};
    const top = { ...args };
    delete top[nestedKey];
    for (const key of omit)
        delete top[key];
    return { ...nested, ...top };
}
const formShowIfSchema = {
    type: "object",
    required: ["fieldKey", "op"],
    properties: {
        fieldKey: { type: "string", description: "Key of another field that controls visibility" },
        op: {
            type: "string",
            enum: ["eq", "neq", "contains", "empty", "notEmpty", "truthy", "falsy"],
        },
        value: {
            description: "Compared value for eq/neq/contains",
        },
    },
};
const formFieldSchema = {
    type: "object",
    required: ["key", "label", "type"],
    properties: {
        key: { type: "string", description: "Stable field name, e.g. email or phone" },
        label: { type: "string" },
        type: {
            type: "string",
            enum: ["text", "email", "tel", "phone", "textarea", "select", "checkbox", "number"],
        },
        required: { type: "boolean" },
        placeholder: { type: "string" },
        options: {
            type: "array",
            items: { type: "string" },
            description: "Required when type is select",
        },
        showIf: formShowIfSchema,
    },
};
const formStepSchema = {
    type: "object",
    required: ["title", "fields"],
    properties: {
        id: { type: "string" },
        title: { type: "string" },
        fields: { type: "array", items: formFieldSchema },
    },
};
/** Champs d'un contact (les outils acceptent aussi l'ancien paramètre `body`). */
const contactFields = {
    email: { type: "string", description: "Contact email (required)" },
    first_name: { type: "string" },
    last_name: { type: "string" },
    custom_fields: { type: "object", description: "Custom contact fields" },
};
const workflowNodeSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
        type: {
            type: "string",
            description: "startNode, sendEmail, waitNode, conditionNode, abTestNode, endNode",
        },
        position: {
            type: "object",
            properties: { x: { type: "number" }, y: { type: "number" } },
        },
        data: {
            type: "object",
            description: "Node settings. Email nodes: subject and html (or html_content). Start node: triggerType.",
            properties: {
                label: { type: "string" },
                subject: { type: "string" },
                html: { type: "string" },
                html_content: { type: "string" },
                template_id: { type: "string" },
                fromName: { type: "string" },
                triggerType: { type: "string" },
            },
        },
    },
};
const workflowEdgeSchema = {
    type: "object",
    properties: {
        id: { type: "string" },
        source: { type: "string", description: "Node id the arrow leaves" },
        target: { type: "string", description: "Node id the arrow reaches" },
        sourceHandle: { type: "string" },
        targetHandle: { type: "string" },
    },
};
const variationInputSchema = {
    type: "object",
    properties: {
        name: { type: "string" },
        description: { type: "string" },
        sku: { type: "string" },
        image_url: { type: "string" },
        price: { type: "number", description: "Decimal price, e.g. 49" },
        amount_cents: { type: "integer" },
        currency: { type: "string" },
        billing: { type: "string", enum: ["one_time", "recurring"] },
        recurring_interval: { type: "string", enum: ["month", "year"] },
        active: { type: "boolean" },
    },
};
export const tools = [
    {
        name: "meiliot_get_me",
        description: "Get token owner, plan limits and API phases. A limit of -1 means unlimited. If is_admin is true, workflows and funnels are unlimited even when tier is free. Do not stop creating them because the tier says free.",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/me"),
    },
    {
        name: "meiliot_get_ai_context",
        description: "Snapshot for agents: business context, sites, counts, limits",
        inputSchema: {
            type: "object",
            properties: { site: { type: "string", description: "Optional studio_subdomain_id" } },
        },
        handler: (c, a) => c.get("/me/ai-context", { site: str(a.site) }),
    },
    {
        name: "meiliot_get_business_context",
        description: "Read business context (profile or site)",
        inputSchema: {
            type: "object",
            properties: { site: { type: "string" } },
        },
        handler: (c, a) => c.get("/me/business-context", { site: str(a.site) }),
    },
    {
        name: "meiliot_patch_business_context",
        description: "Update business context fields",
        inputSchema: {
            type: "object",
            properties: {
                site: { type: "string" },
                patch: { type: "object", additionalProperties: { type: "string" } },
            },
            required: ["patch"],
        },
        handler: (c, a) => {
            const path = a.site
                ? `/me/business-context?site=${encodeURIComponent(String(a.site))}`
                : "/me/business-context";
            return c.patch(path, a.patch);
        },
    },
    {
        name: "meiliot_send_email",
        description: "Send an email via the Meiliot gateway (verified from + plan quotas). Each recipient gets their own message, 50 at most; unsubscribed contacts are skipped and reported. For larger sends create a campaign. Counts on the dashboard emails-sent graph. Required: from, to, subject, html. Optional: reply_to, campaign_id, campaign_name.",
        inputSchema: {
            type: "object",
            properties: {
                from: { type: "string", description: "Verified sender address" },
                to: {
                    oneOf: [
                        { type: "string" },
                        { type: "array", items: { type: "string" } },
                    ],
                },
                subject: { type: "string" },
                html: { type: "string" },
                reply_to: { type: "string" },
                campaign_id: {
                    type: "string",
                    description: "Existing campaign id to increment on the graph",
                },
                campaign_name: {
                    type: "string",
                    description: "Name when auto-creating a one-shot campaign row",
                },
            },
            required: ["from", "to", "subject", "html"],
        },
        handler: (c, a) => c.post("/emails/send", a),
    },
    {
        name: "meiliot_emails_quota",
        description: "Get email send quota",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/emails/quota"),
    },
    {
        name: "meiliot_campaigns_list",
        description: "List email campaigns (dashboard graph source)",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/campaigns"),
    },
    {
        name: "meiliot_campaigns_get",
        description: "Get campaign by id",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.get(`/campaigns/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_campaigns_create",
        description: "Create a draft campaign in Meiliot. Required: name, subject, from_email, html. Optional: from_name, list_ids, reply_to.",
        inputSchema: {
            type: "object",
            properties: {
                name: { type: "string" },
                subject: { type: "string" },
                from_email: { type: "string" },
                from_name: { type: "string" },
                html: { type: "string" },
                list_ids: { type: "array", items: { type: "string" } },
                reply_to: { type: "string" },
            },
            required: ["name", "subject", "from_email", "html"],
        },
        handler: (c, a) => c.post("/campaigns", a),
    },
    {
        name: "meiliot_campaigns_send",
        description: "Send a draft campaign to its lists. A campaign can be sent only once. Above 10 recipients it is sent in the background (status queued): follow it with meiliot_campaigns_get.",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.post(`/campaigns/${seg(a.id, "id")}/send`, {}),
    },
    {
        name: "meiliot_inbox_list",
        description: "List inbox emails (INBOX, Sent, Trash, Spam, Archive). Optional folder, limit, search, cursor.",
        inputSchema: {
            type: "object",
            properties: {
                folder: { type: "string" },
                limit: { type: "number" },
                search: { type: "string" },
                cursor: { type: "string" },
            },
        },
        handler: (c, a) => {
            const q = new URLSearchParams();
            if (a.folder)
                q.set("folder", String(a.folder));
            if (a.limit != null)
                q.set("limit", String(a.limit));
            if (a.search)
                q.set("search", String(a.search));
            if (a.cursor)
                q.set("cursor", String(a.cursor));
            const qs = q.toString();
            return c.get(`/inbox/emails${qs ? `?${qs}` : ""}`);
        },
    },
    {
        name: "meiliot_inbox_get",
        description: "Get full inbox email by id (html/text body)",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.get(`/inbox/emails/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_templates_list",
        description: "List email templates",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/templates"),
    },
    {
        name: "meiliot_templates_get",
        description: "Get email template by id",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.get(`/templates/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_templates_create",
        description: "Create an email template. Required: name. Pass subject and html (or html_content). Meiliot stores it as a visual editor document with a ROOT node. Do not invent Craft.js JSON.",
        inputSchema: {
            type: "object",
            properties: {
                name: { type: "string" },
                subject: { type: "string" },
                html: { type: "string", description: "Email HTML. Alias: html_content." },
                html_content: { type: "string" },
                text_content: { type: "string" },
            },
            required: ["name"],
        },
        handler: (c, a) => c.post("/templates", a),
    },
    {
        name: "meiliot_templates_update",
        description: "Update an email template: name, subject, html (or html_content), text, category.",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string" },
                name: { type: "string" },
                description: { type: "string" },
                category: { type: "string" },
                subject: { type: "string" },
                html: { type: "string", description: "Email HTML. Alias: html_content." },
                html_content: { type: "string" },
                text: { type: "string" },
                text_content: { type: "string" },
            },
            required: ["id"],
        },
        handler: (c, a) => c.patch(`/templates/${seg(a.id, "id")}`, mergedBody(a, "patch", ["id"])),
    },
    {
        name: "meiliot_templates_delete",
        description: "Delete email template",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.delete(`/templates/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_products_list",
        description: "List products, including tickets. Filter with product_type=ticket and studio_subdomain_id for one boutique.",
        inputSchema: {
            type: "object",
            properties: {
                limit: { type: "string" },
                status: { type: "string" },
                product_type: { type: "string", enum: ["digital", "physical", "course", "ticket"] },
                studio_subdomain_id: { type: "string", description: "Boutique / site Studio" },
                q: { type: "string" },
            },
        },
        handler: (c, a) => c.get("/products", {
            limit: str(a.limit),
            status: str(a.status),
            product_type: str(a.product_type),
            studio_subdomain_id: str(a.studio_subdomain_id),
            q: str(a.q),
        }),
    },
    {
        name: "meiliot_products_get",
        description: "Get product by id",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.get(`/products/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_products_create",
        description: "Create a product or a QR ticket. product_type=ticket plus studio_subdomain_id creates the ticket on that boutique and tracks stock_quantity. Set status=active so it is sellable. Public page is https://{site}.meiliot.com/p/{slug}. On a landing page use <div data-meiliot-store-product-card=\"1\" data-meiliot-store-product-id=\"ID\" data-meiliot-store-price-id=\"PRICE_ID\"></div> with ids from the response. price is a decimal amount (29.9), not cents, unless you pass amount_cents.",
        inputSchema: {
            type: "object",
            required: ["name"],
            properties: {
                name: { type: "string" },
                slug: { type: "string" },
                description: { type: "string" },
                product_type: { type: "string", enum: ["digital", "physical", "course", "ticket"] },
                status: { type: "string", enum: ["draft", "active", "archived"] },
                price: { type: "number", description: "Decimal price, e.g. 49. Tickets may be 0." },
                amount_cents: { type: "integer" },
                currency: { type: "string", description: "ISO code, e.g. eur" },
                stock_quantity: { type: "integer", description: "Places left. Required in practice for product_type=ticket." },
                billing: { type: "string", enum: ["one_time", "recurring"] },
                recurring_interval: { type: "string", enum: ["month", "year"] },
                image_url: { type: "string" },
                image_urls: { type: "array", items: { type: "string" } },
                studio_subdomain_id: { type: "string" },
                seo_title: { type: "string" },
                seo_description: { type: "string" },
                variations: {
                    type: "array",
                    description: "Optional. If omitted, one Standard variation is created from price.",
                    items: variationInputSchema,
                },
            },
        },
        handler: (c, a) => c.post("/products", mergedBody(a, "body")),
    },
    {
        name: "meiliot_products_update",
        description: "Update product fields (name, description, status, images, seo). Does not change price — use meiliot_products_prices_create for a new price.",
        inputSchema: {
            type: "object",
            required: ["id"],
            properties: {
                id: { type: "string" },
                name: { type: "string" },
                slug: { type: "string" },
                description: { type: "string" },
                product_type: { type: "string", enum: ["digital", "physical", "course", "ticket"] },
                status: { type: "string", enum: ["draft", "active", "archived"] },
                stock_quantity: { type: "integer", description: "Places left when product_type is ticket." },
                image_url: { type: "string" },
                image_urls: { type: "array", items: { type: "string" } },
                seo_title: { type: "string" },
                seo_description: { type: "string" },
                studio_subdomain_id: { type: "string" },
            },
        },
        handler: (c, a) => c.patch(`/products/${seg(a.id, "id")}`, mergedBody(a, "patch", ["id"])),
    },
    {
        name: "meiliot_products_delete",
        description: "Delete store product",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.delete(`/products/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_products_variations_create",
        description: "Add a product variation. Include price to create its price in the same call.",
        inputSchema: {
            type: "object",
            required: ["id", "name"],
            properties: {
                id: { type: "string", description: "Product id" },
                name: { type: "string" },
                description: { type: "string" },
                sku: { type: "string" },
                price: { type: "number" },
                currency: { type: "string" },
                billing: { type: "string", enum: ["one_time", "recurring"] },
                recurring_interval: { type: "string", enum: ["month", "year"] },
                image_url: { type: "string" },
                active: { type: "boolean" },
            },
        },
        handler: (c, a) => c.post(`/products/${seg(a.id, "id")}/variations`, mergedBody(a, "body", ["id"])),
    },
    {
        name: "meiliot_products_prices_create",
        description: "Add a price to a product or to one variation (store_variation_id).",
        inputSchema: {
            type: "object",
            required: ["id"],
            properties: {
                id: { type: "string", description: "Product id" },
                store_variation_id: { type: "string" },
                price: { type: "number" },
                amount_cents: { type: "integer" },
                currency: { type: "string" },
                billing: { type: "string", enum: ["one_time", "recurring"] },
                recurring_interval: { type: "string", enum: ["month", "year"] },
                active: { type: "boolean" },
            },
        },
        handler: (c, a) => c.post(`/products/${seg(a.id, "id")}/prices`, mergedBody(a, "body", ["id"])),
    },
    {
        name: "meiliot_products_course_put",
        description: "Set course modules and lessons. product_type must be course. Create modules with client_key, then lessons whose module_id equals that client_key. content_type: video | text | pdf | audio | download | quiz.",
        inputSchema: {
            type: "object",
            required: ["id"],
            properties: {
                id: { type: "string" },
                sequential_unlock: { type: "boolean" },
                modules: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            client_key: { type: "string" },
                            title: { type: "string" },
                            description: { type: "string" },
                            sort_order: { type: "integer" },
                        },
                    },
                },
                lessons: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            module_id: { type: "string", description: "Module client_key or uuid" },
                            title: { type: "string" },
                            content_type: { type: "string" },
                            payload: { type: "object" },
                            sort_order: { type: "integer" },
                        },
                    },
                },
            },
        },
        handler: (c, a) => c.put(`/products/${seg(a.id, "id")}/course`, mergedBody(a, "body", ["id"])),
    },
    {
        name: "meiliot_forms_list",
        description: "List forms",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/forms"),
    },
    {
        name: "meiliot_forms_get",
        description: "Get a form. embed_html is the full form markup (labels, inputs, submit). Paste it into the Studio page.",
        inputSchema: {
            type: "object",
            properties: { formId: { type: "string" } },
            required: ["formId"],
        },
        handler: (c, a) => c.get(`/forms/${seg(a.formId, "formId")}`),
    },
    {
        name: "meiliot_forms_create",
        description: "Create a Meiliot form. Required: name and fields (always include an email field), OR mode=steps with steps[]. Response embed_html is the FULL form markup, with labels, inputs and a submit button. Paste that embed_html as-is into the Studio page HTML. Never replace it with an empty <form> tag. Optional showIf on fields for conditional visibility.",
        inputSchema: {
            type: "object",
            required: ["name"],
            properties: {
                name: { type: "string" },
                status: { type: "string", enum: ["active", "draft"] },
                list_ids: { type: "array", items: { type: "string" } },
                mode: { type: "string", enum: ["classic", "steps"] },
                fields: { type: "array", items: formFieldSchema },
                steps: { type: "array", items: formStepSchema },
                success_message: { type: "string" },
                redirect_url: { type: "string" },
            },
        },
        handler: (c, a) => c.post("/forms", mergedBody(a, "body")),
    },
    {
        name: "meiliot_forms_update",
        description: "Update a form name, lists, fields, steps/showIf, success message or redirect. Fields replace settings.fields. Pass mode=steps with steps for Typeform-like multi-step forms.",
        inputSchema: {
            type: "object",
            required: ["formId"],
            properties: {
                formId: { type: "string" },
                name: { type: "string" },
                status: { type: "string" },
                list_ids: { type: "array", items: { type: "string" } },
                mode: { type: "string", enum: ["classic", "steps"] },
                fields: { type: "array", items: formFieldSchema },
                steps: { type: "array", items: formStepSchema },
                success_message: { type: "string" },
                redirect_url: { type: "string" },
            },
        },
        handler: (c, a) => c.patch(`/forms/${seg(a.formId, "formId")}`, mergedBody(a, "patch", ["formId"])),
    },
    {
        name: "meiliot_forms_delete",
        description: "Delete form",
        inputSchema: {
            type: "object",
            properties: { formId: { type: "string" } },
            required: ["formId"],
        },
        handler: (c, a) => c.delete(`/forms/${seg(a.formId, "formId")}`),
    },
    {
        name: "meiliot_forms_submit",
        description: "Submit a form as the account owner. Required: formId and email. Extra answers go in fields keyed by each field key.",
        inputSchema: {
            type: "object",
            required: ["formId", "email"],
            properties: {
                formId: { type: "string" },
                email: { type: "string" },
                first_name: { type: "string" },
                last_name: { type: "string" },
                fields: { type: "object", additionalProperties: true },
            },
        },
        handler: (c, a) => c.post(`/forms/${seg(a.formId, "formId")}/submissions`, mergedBody(a, "body", ["formId"])),
    },
    {
        name: "meiliot_calendars_list",
        description: "List calendars",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/calendars"),
    },
    {
        name: "meiliot_calendars_get",
        description: "Get calendar",
        inputSchema: {
            type: "object",
            properties: { calendarId: { type: "string" } },
            required: ["calendarId"],
        },
        handler: (c, a) => c.get(`/calendars/${seg(a.calendarId, "calendarId")}`),
    },
    {
        name: "meiliot_calendars_create",
        description: "Create a bookable calendar. Required: name. If availability is omitted, Monday–Friday 09:00–17:00 is saved (day_of_week 0=Sunday … 6=Saturday). Response includes embed_html. On a Studio page paste <div class=\"meiliot-calendar-widget\" data-calendar-id=\"ID\"></div>. Do not invent a slug in data-calendar-id.",
        inputSchema: {
            type: "object",
            required: ["name"],
            properties: {
                name: { type: "string" },
                description: { type: "string" },
                timezone: { type: "string", description: "IANA zone, default Europe/Paris" },
                duration_minutes: { type: "integer" },
                buffer_time: { type: "integer", description: "Minutes between bookings" },
                min_booking_notice: { type: "integer", description: "Minutes of notice" },
                max_bookings_per_day: { type: "integer" },
                price: { type: "number" },
                currency: { type: "string" },
                payment_required: { type: "boolean" },
                is_active: { type: "boolean" },
                availability: {
                    type: "array",
                    items: {
                        type: "object",
                        required: ["day_of_week", "start_time", "end_time"],
                        properties: {
                            day_of_week: { type: "integer", minimum: 0, maximum: 6 },
                            start_time: { type: "string", description: "HH:MM" },
                            end_time: { type: "string", description: "HH:MM" },
                            is_available: { type: "boolean" },
                        },
                    },
                },
            },
        },
        handler: (c, a) => c.post("/calendars", mergedBody(a, "body")),
    },
    {
        name: "meiliot_calendars_update",
        description: "Update calendar settings (not weekly hours — use meiliot_calendars_availability_put).",
        inputSchema: {
            type: "object",
            required: ["calendarId"],
            properties: {
                calendarId: { type: "string" },
                name: { type: "string" },
                description: { type: "string" },
                timezone: { type: "string" },
                duration_minutes: { type: "integer" },
                buffer_time: { type: "integer" },
                min_booking_notice: { type: "integer" },
                max_bookings_per_day: { type: "integer" },
                price: { type: "number" },
                currency: { type: "string" },
                payment_required: { type: "boolean" },
                is_active: { type: "boolean" },
                redirect_url: { type: "string" },
            },
        },
        handler: (c, a) => c.patch(`/calendars/${seg(a.calendarId, "calendarId")}`, mergedBody(a, "patch", ["calendarId"])),
    },
    {
        name: "meiliot_calendars_delete",
        description: "Delete calendar",
        inputSchema: {
            type: "object",
            properties: { calendarId: { type: "string" } },
            required: ["calendarId"],
        },
        handler: (c, a) => c.delete(`/calendars/${seg(a.calendarId, "calendarId")}`),
    },
    {
        name: "meiliot_calendars_book",
        description: "Create a booking. Required: calendarId, start_at, end_at (ISO-8601), client_email, client_name. The slot should fall inside weekly availability.",
        inputSchema: {
            type: "object",
            required: ["calendarId", "start_at", "end_at", "client_email", "client_name"],
            properties: {
                calendarId: { type: "string" },
                start_at: { type: "string" },
                end_at: { type: "string" },
                client_email: { type: "string" },
                client_name: { type: "string" },
                client_phone: { type: "string" },
                offer_id: { type: "string" },
                message: { type: "string" },
            },
        },
        handler: (c, a) => c.post(`/calendars/${seg(a.calendarId, "calendarId")}/bookings`, mergedBody(a, "body", ["calendarId"])),
    },
    {
        name: "meiliot_calendars_bookings_list",
        description: "List the latest bookings of a calendar",
        inputSchema: {
            type: "object",
            required: ["calendarId"],
            properties: { calendarId: { type: "string" } },
        },
        handler: (c, a) => c.get(`/calendars/${seg(a.calendarId, "calendarId")}/bookings`),
    },
    {
        name: "meiliot_calendars_availability_get",
        description: "List weekly opening hours. day_of_week 0=Sunday … 6=Saturday.",
        inputSchema: {
            type: "object",
            required: ["calendarId"],
            properties: { calendarId: { type: "string" } },
        },
        handler: (c, a) => c.get(`/calendars/${seg(a.calendarId, "calendarId")}/availability`),
    },
    {
        name: "meiliot_calendars_availability_put",
        description: "Replace weekly opening hours. Pass rules: [{ day_of_week, start_time HH:MM, end_time HH:MM }]. Empty rules close the calendar.",
        inputSchema: {
            type: "object",
            required: ["calendarId", "rules"],
            properties: {
                calendarId: { type: "string" },
                rules: {
                    type: "array",
                    items: {
                        type: "object",
                        required: ["day_of_week", "start_time", "end_time"],
                        properties: {
                            day_of_week: { type: "integer" },
                            start_time: { type: "string" },
                            end_time: { type: "string" },
                            is_available: { type: "boolean" },
                        },
                    },
                },
            },
        },
        handler: (c, a) => c.put(`/calendars/${seg(a.calendarId, "calendarId")}/availability`, { rules: a.rules }),
    },
    {
        name: "meiliot_calendars_offers_list",
        description: "List bookable offers (duration and price) on a calendar",
        inputSchema: {
            type: "object",
            required: ["calendarId"],
            properties: { calendarId: { type: "string" } },
        },
        handler: (c, a) => c.get(`/calendars/${seg(a.calendarId, "calendarId")}/offers`),
    },
    {
        name: "meiliot_calendars_offers_create",
        description: "Create a calendar offer. Required: calendarId and title. duration_minutes defaults to 30, price to 0.",
        inputSchema: {
            type: "object",
            required: ["calendarId", "title"],
            properties: {
                calendarId: { type: "string" },
                title: { type: "string" },
                description: { type: "string" },
                duration_minutes: { type: "integer" },
                price: { type: "number" },
                currency: { type: "string" },
                image_url: { type: "string", description: "https URL" },
                is_active: { type: "boolean" },
                sort_order: { type: "integer" },
            },
        },
        handler: (c, a) => c.post(`/calendars/${seg(a.calendarId, "calendarId")}/offers`, mergedBody(a, "body", ["calendarId"])),
    },
    {
        name: "meiliot_calendars_offers_update",
        description: "Update a calendar offer",
        inputSchema: {
            type: "object",
            required: ["calendarId", "offerId"],
            properties: {
                calendarId: { type: "string" },
                offerId: { type: "string" },
                title: { type: "string" },
                description: { type: "string" },
                duration_minutes: { type: "integer" },
                price: { type: "number" },
                currency: { type: "string" },
                image_url: { type: "string" },
                is_active: { type: "boolean" },
                sort_order: { type: "integer" },
            },
        },
        handler: (c, a) => c.patch(`/calendars/${seg(a.calendarId, "calendarId")}/offers/${seg(a.offerId, "offerId")}`, mergedBody(a, "patch", ["calendarId", "offerId"])),
    },
    {
        name: "meiliot_calendars_offers_delete",
        description: "Delete a calendar offer",
        inputSchema: {
            type: "object",
            required: ["calendarId", "offerId"],
            properties: {
                calendarId: { type: "string" },
                offerId: { type: "string" },
            },
        },
        handler: (c, a) => c.delete(`/calendars/${seg(a.calendarId, "calendarId")}/offers/${seg(a.offerId, "offerId")}`),
    },
    {
        name: "meiliot_lists_list",
        description: "List contact lists",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/lists"),
    },
    {
        name: "meiliot_lists_create",
        description: "Create contact list",
        inputSchema: {
            type: "object",
            properties: { name: { type: "string" } },
            required: ["name"],
        },
        handler: (c, a) => c.post("/lists", { name: a.name }),
    },
    {
        name: "meiliot_lists_delete",
        description: "Delete contact list",
        inputSchema: {
            type: "object",
            properties: { listId: { type: "string" } },
            required: ["listId"],
        },
        handler: (c, a) => c.delete(`/lists/${seg(a.listId, "listId")}`),
    },
    {
        name: "meiliot_lists_contacts",
        description: "List contacts in a list",
        inputSchema: {
            type: "object",
            properties: {
                listId: { type: "string" },
                limit: { type: "string" },
                cursor: { type: "string" },
            },
            required: ["listId"],
        },
        handler: (c, a) => c.get(`/lists/${seg(a.listId, "listId")}/contacts`, {
            limit: str(a.limit),
            cursor: str(a.cursor),
        }),
    },
    {
        name: "meiliot_lists_add_contact",
        description: "Add a contact to a list, or update it if the email already exists. Required: listId and email. Optional: first_name, last_name, custom_fields.",
        inputSchema: {
            type: "object",
            properties: {
                listId: { type: "string", description: "List id from meiliot_lists_list" },
                ...contactFields,
            },
            required: ["listId", "email"],
        },
        handler: (c, a) => c.post(`/lists/${seg(a.listId, "listId")}/contacts`, mergedBody(a, "body", ["listId"])),
    },
    {
        name: "meiliot_workflows_list",
        description: "List workflows",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/workflows"),
    },
    {
        name: "meiliot_workflows_get",
        description: "Get workflow",
        inputSchema: {
            type: "object",
            properties: { workflowId: { type: "string" } },
            required: ["workflowId"],
        },
        handler: (c, a) => c.get(`/workflows/${seg(a.workflowId, "workflowId")}`),
    },
    {
        name: "meiliot_workflows_create",
        description: "Create a workflow. Required: name. Pass the graph as nodes (startNode, sendEmail, waitNode…) and edges (source → target node id). Admin accounts are unlimited. For each email node pass subject and html (or htmlContent). Meiliot stores a Craft.js document with a ROOT node in templateContent. Do not invent Craft.js JSON.",
        inputSchema: {
            type: "object",
            properties: {
                name: { type: "string", description: "Workflow name" },
                description: { type: "string" },
                status: { type: "string" },
                studio_subdomain_id: { type: "string" },
                nodes: { type: "array", items: workflowNodeSchema },
                edges: { type: "array", items: workflowEdgeSchema },
                triggers: { type: "array", items: { type: "object" } },
            },
            required: ["name"],
        },
        handler: (c, a) => c.post("/workflows", mergedBody(a, "body")),
    },
    {
        name: "meiliot_workflows_update",
        description: "Update a workflow: name, description, status, or its graph (nodes and edges). Email nodes must pass subject and html (or htmlContent). Meiliot rewrites them into a Craft.js document with a ROOT node. Do not invent Craft.js JSON.",
        inputSchema: {
            type: "object",
            properties: {
                workflowId: { type: "string" },
                name: { type: "string" },
                description: { type: "string" },
                status: { type: "string" },
                nodes: { type: "array", items: workflowNodeSchema },
                edges: { type: "array", items: workflowEdgeSchema },
                triggers: { type: "array", items: { type: "object" } },
            },
            required: ["workflowId"],
        },
        handler: (c, a) => c.patch(`/workflows/${seg(a.workflowId, "workflowId")}`, mergedBody(a, "patch", ["workflowId"])),
    },
    {
        name: "meiliot_workflows_delete",
        description: "Delete workflow",
        inputSchema: {
            type: "object",
            properties: { workflowId: { type: "string" } },
            required: ["workflowId"],
        },
        handler: (c, a) => c.delete(`/workflows/${seg(a.workflowId, "workflowId")}`),
    },
    {
        name: "meiliot_workflows_emails_list",
        description: "List email nodes in workflow",
        inputSchema: {
            type: "object",
            properties: { workflowId: { type: "string" } },
            required: ["workflowId"],
        },
        handler: (c, a) => c.get(`/workflows/${seg(a.workflowId, "workflowId")}/emails`),
    },
    {
        name: "meiliot_workflows_emails_upsert",
        description: "Add or update an email inside a workflow. Required: subject and html (or html_content). Meiliot stores templateContent as a Craft.js document with a ROOT node, and keeps the HTML for sending. Do not invent Craft.js JSON.",
        inputSchema: {
            type: "object",
            properties: {
                workflowId: { type: "string" },
                node_id: {
                    type: "string",
                    description: "Email node to update. Omit to add a new email.",
                },
                subject: { type: "string", description: "Email subject (required)" },
                html: { type: "string", description: "Email HTML. Alias: html_content." },
                html_content: { type: "string" },
                template_id: { type: "string" },
                fromName: { type: "string" },
            },
            required: ["workflowId"],
        },
        handler: (c, a) => c.post(`/workflows/${seg(a.workflowId, "workflowId")}/emails`, mergedBody(a, "body", ["workflowId"])),
    },
    {
        name: "meiliot_workflows_emails_delete",
        description: "Remove email node from workflow",
        inputSchema: {
            type: "object",
            properties: { workflowId: { type: "string" }, nodeId: { type: "string" } },
            required: ["workflowId", "nodeId"],
        },
        handler: (c, a) => c.delete(`/workflows/${seg(a.workflowId, "workflowId")}/emails/${seg(a.nodeId, "nodeId")}`),
    },
    {
        name: "meiliot_workflows_trigger",
        description: "Trigger workflow for contact_ids",
        inputSchema: {
            type: "object",
            properties: {
                workflowId: { type: "string" },
                contact_ids: { type: "array", items: { type: "string" } },
            },
            required: ["workflowId", "contact_ids"],
        },
        handler: (c, a) => c.post(`/workflows/${seg(a.workflowId, "workflowId")}/trigger`, {
            contact_ids: a.contact_ids,
        }),
    },
    {
        name: "meiliot_funnels_list",
        description: "List funnels. Each item includes steps_count. Use meiliot_funnels_get for public_url.",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/funnels"),
    },
    {
        name: "meiliot_funnels_get",
        description: "Get a funnel with its steps, each public_url, and the entry public_url.",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.get(`/funnels/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_funnels_create",
        description: "Create a funnel on a Studio site. Required: studio_subdomain_id and name. If the Studio pages already exist, pass steps: [{ landing_page_id, name, step_type }] and do not pass template. Those pages become the funnel, in order. template (optin, squeeze, tripwire, booking, product, call) is only for generating new default pages; it must not be used when pages already exist, or Meiliot creates a second unused opt-in and thank-you. Omit template when attaching pages. step_type: landing, lead_magnet, sales, checkout, upsell, thank_you, booking. Response includes public_url.",
        inputSchema: {
            type: "object",
            required: ["studio_subdomain_id", "name"],
            properties: {
                studio_subdomain_id: { type: "string" },
                name: { type: "string" },
                description: { type: "string" },
                goal: { type: "string" },
                color: { type: "string" },
                template: {
                    type: "string",
                    enum: ["blank", "optin", "squeeze", "tripwire", "booking", "product", "call"],
                    description: "Omit or use blank when steps already point at Studio pages.",
                },
                publish: { type: "boolean", description: "Default true when steps or a template are provided." },
                steps: {
                    type: "array",
                    description: "Existing Studio pages to use, in funnel order. Replaces any template.",
                    items: {
                        type: "object",
                        required: ["landing_page_id"],
                        properties: {
                            landing_page_id: { type: "string" },
                            name: { type: "string" },
                            step_type: {
                                type: "string",
                                enum: ["landing", "lead_magnet", "sales", "checkout", "upsell", "downsell", "thank_you", "booking", "custom"],
                            },
                            sort_order: { type: "number" },
                        },
                    },
                },
            },
        },
        handler: (c, a) => c.post("/funnels", mergedBody(a, "body")),
    },
    {
        name: "meiliot_funnels_update",
        description: "Update an existing funnel. To attach Studio pages that already exist, pass steps: [{ landing_page_id, name, step_type }]. Do not create another funnel. Set publish=true to put those pages online. Response includes public_url.",
        inputSchema: {
            type: "object",
            required: ["id"],
            properties: {
                id: { type: "string" },
                name: { type: "string" },
                description: { type: "string" },
                goal: { type: "string" },
                color: { type: "string" },
                status: { type: "string", enum: ["draft", "published"] },
                publish: { type: "boolean" },
                steps: {
                    type: "array",
                    description: "Replace the funnel steps with these existing Studio pages.",
                    items: {
                        type: "object",
                        required: ["landing_page_id"],
                        properties: {
                            landing_page_id: { type: "string" },
                            name: { type: "string" },
                            step_type: {
                                type: "string",
                                enum: ["landing", "lead_magnet", "sales", "checkout", "upsell", "downsell", "thank_you", "booking", "custom"],
                            },
                            sort_order: { type: "number" },
                        },
                    },
                },
            },
        },
        handler: (c, a) => c.patch(`/funnels/${seg(a.id, "id")}`, mergedBody(a, "patch", ["id"])),
    },
    {
        name: "meiliot_funnels_delete",
        description: "Delete funnel",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.delete(`/funnels/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_funnels_steps_get",
        description: "List funnel steps",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.get(`/funnels/${seg(a.id, "id")}/steps`),
    },
    {
        name: "meiliot_funnels_steps_put",
        description: "Attach existing Studio pages to a funnel, in order. Required: id and steps: [{ landing_page_id, name, step_type }]. step_type is landing, lead_magnet, sales, checkout, upsell, thank_you or booking. This replaces the funnel links only. It does not create pages and it does not delete the Studio pages. Use the ids of the pages you already published. Do not create a new funnel if one already exists.",
        inputSchema: {
            type: "object",
            required: ["id", "steps"],
            properties: {
                id: { type: "string" },
                steps: {
                    type: "array",
                    items: {
                        type: "object",
                        required: ["landing_page_id"],
                        properties: {
                            name: { type: "string" },
                            landing_page_id: { type: "string" },
                            step_type: {
                                type: "string",
                                enum: ["landing", "lead_magnet", "sales", "checkout", "upsell", "downsell", "thank_you", "booking", "custom"],
                            },
                            sort_order: { type: "number" },
                        },
                    },
                },
            },
        },
        handler: (c, a) => c.put(`/funnels/${seg(a.id, "id")}/steps`, mergedBody(a, "body", ["id"])),
    },
    {
        name: "meiliot_graph_adapters_list",
        description: "List Graph DataSource adapters (meiliot_site, meiliot_email, csv_json, http_json, youtube, Instagram, tiktok) and their metrics. Social adapters are manual series in V1.",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/studio/graph/adapters"),
    },
    {
        name: "meiliot_graph_embed",
        description: "Build a meiliot-graph HTML snippet to paste into a Studio page. Optional: title, chart_type (line|bar|area), color, range, sources [{id,kind,metric,label,raw?,url?,points?}].",
        inputSchema: {
            type: "object",
            properties: {
                title: { type: "string" },
                chart_type: { type: "string", enum: ["line", "bar", "area"] },
                color: { type: "string" },
                range: { type: "string" },
                sources: { type: "array", items: { type: "object" } },
            },
        },
        handler: (c, a) => c.post("/studio/graph/embed", mergedBody(a, "body")),
    },
    {
        name: "meiliot_graph_series",
        description: "Fetch normalized time series for graph sources (owner-scoped). Pass sources + optional studio_subdomain_id, range.",
        inputSchema: {
            type: "object",
            required: ["sources"],
            properties: {
                sources: { type: "array", items: { type: "object" } },
                studio_subdomain_id: { type: "string" },
                range: { type: "string" },
                from: { type: "string" },
                to: { type: "string" },
            },
        },
        handler: (c, a) => c.post("/studio/graph/series", mergedBody(a, "body")),
    },
    {
        name: "meiliot_studio_sites_list",
        description: "List Studio sites (subdomains). Returns id, slug, main_page, public_urls (e.g. https://{slug}.meiliot.com/). Use studio_subdomain_id from here when creating pages.",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/studio/sites"),
    },
    {
        name: "meiliot_studio_pages_list",
        description: "List Studio landing pages (optional filter by site)",
        inputSchema: {
            type: "object",
            properties: {
                studio_subdomain_id: {
                    type: "string",
                    description: "Filter by site UUID from meiliot_studio_sites_list",
                },
            },
        },
        handler: (c, a) => c.get("/studio/pages", {
            studio_subdomain_id: str(a.studio_subdomain_id),
        }),
    },
    {
        name: "meiliot_studio_pages_get",
        description: "Get Studio page (includes public_urls)",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.get(`/studio/pages/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_studio_pages_create",
        description: "Create a Studio landing page with HTML/CSS. Required: studio_subdomain_id + title. Set is_main_page=true to serve at site root (/). Set status=published so the page is public. HEADER/FOOTER: call meiliot_studio_chrome_list first. If a header exists, pass chrome_header_id and do NOT write a new one. If none exists, write ONE real header and set save_site_header=true (header_name) on the first page only, then reuse site_chrome.saved_header_id on every other page. Same for footer (chrome_footer_id / save_site_footer). A real header is <header class=\"site-nav\" data-block-type=\"header\" data-gjs-type=\"studio-header\" data-mh-custom=\"1\"><a class=\"brand\" href=\"/\">Name</a><nav class=\"primary-nav nav-links nav-links-desktop\"><a href=\"/page\">Label</a></nav><details class=\"mobile-menu\"><summary>Menu</summary><div class=\"mobile-menu-panel\">same links</div></details></header> OR the canonical mh-* header (mh-nav, mh-burger, mh-mobile-menu). Never put menu links only in a div. CSS must hide .nav-links-desktop and show .mobile-menu below 1050px. For a form, paste the embed_html returned by meiliot_forms_create (it already contains the inputs). Also: calendar <div class=\"meiliot-calendar-widget\" data-calendar-id=\"ID\"></div>, product card <div data-meiliot-store-product-card=\"1\" data-meiliot-store-product-id=\"ID\" data-meiliot-store-price-id=\"PRICE_ID\"></div>, blog list <section data-meiliot-blog-carousel=\"1\" data-meiliot-blog-limit=\"12\"></section>, graph <div class=\"meiliot-graph\" data-meiliot-graph=\"1\" data-graph-type=\"line\" data-graph-sources='[{\"id\":\"s1\",\"kind\":\"meiliot_site\",\"metric\":\"pageviews\"}]'></div>. Use real ids from the create tools.",
        inputSchema: {
            type: "object",
            properties: {
                studio_subdomain_id: {
                    type: "string",
                    description: "Site UUID from meiliot_studio_sites_list",
                },
                title: { type: "string" },
                slug: { type: "string" },
                html: { type: "string", description: "Full page HTML body/content" },
                css: { type: "string", description: "Page CSS (persisted)" },
                status: {
                    type: "string",
                    description: "draft | published (auto sets published_at)",
                },
                is_main_page: {
                    type: "boolean",
                    description: "If true, becomes the only homepage for the site (root URL)",
                },
                seo_title: { type: "string" },
                seo_description: { type: "string" },
                gjs_data: { type: "object" },
                chrome_header_id: {
                    type: "string",
                    description: "Reuse a saved site header (from meiliot_studio_chrome_list). Do not invent a new header when this is set.",
                },
                chrome_footer_id: {
                    type: "string",
                    description: "Reuse a saved site footer.",
                },
                save_site_header: {
                    type: "boolean",
                    description: "Save this page's header into the site library (first page only). Response includes site_chrome.saved_header_id.",
                },
                save_site_footer: { type: "boolean" },
                header_name: { type: "string" },
                footer_name: { type: "string" },
                body: {
                    type: "object",
                    description: "Optional nested body (merged with top-level fields)",
                },
            },
            required: ["studio_subdomain_id", "title"],
        },
        handler: (c, a) => {
            const nested = a.body && typeof a.body === "object"
                ? a.body
                : {};
            const { body: _ignore, ...top } = a;
            return c.post("/studio/pages", { ...nested, ...top });
        },
    },
    {
        name: "meiliot_studio_pages_update",
        description: "Update Studio page fields (html, css, status, is_main_page, slug, seo…). Setting is_main_page=true demotes the previous homepage. status=published sets published_at.",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string" },
                title: { type: "string" },
                slug: { type: "string" },
                html: { type: "string" },
                css: { type: "string" },
                status: { type: "string" },
                is_main_page: { type: "boolean" },
                published_at: { type: "string" },
                seo_title: { type: "string" },
                seo_description: { type: "string" },
                og_image: { type: "string" },
                gjs_data: { type: "object" },
                chrome_header_id: { type: "string" },
                chrome_footer_id: { type: "string" },
                save_site_header: { type: "boolean" },
                save_site_footer: { type: "boolean" },
                header_name: { type: "string" },
                footer_name: { type: "string" },
                patch: {
                    type: "object",
                    description: "Optional nested patch (merged with top-level fields)",
                },
            },
            required: ["id"],
        },
        handler: (c, a) => {
            const nested = a.patch && typeof a.patch === "object"
                ? a.patch
                : {};
            const { id, patch: _ignore, ...top } = a;
            return c.patch(`/studio/pages/${seg(id, "id")}`, { ...nested, ...top });
        },
    },
    {
        name: "meiliot_studio_pages_delete",
        description: "Delete Studio page (not system pages)",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.delete(`/studio/pages/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_studio_chrome_list",
        description: "List saved headers and footers for a Studio site. Call this BEFORE creating pages. Reuse ids via chrome_header_id / chrome_footer_id so every page shares one navigation. Returns summary.headers and summary.footers ({id,name}). Full html/css is in chrome.headers / chrome.footers.",
        inputSchema: {
            type: "object",
            required: ["siteId"],
            properties: {
                siteId: {
                    type: "string",
                    description: "studio_subdomain_id from meiliot_studio_sites_list",
                },
            },
        },
        handler: (c, a) => c.get(`/studio/sites/${seg(a.siteId, "siteId")}/chrome`),
    },
    {
        name: "meiliot_studio_chrome_save",
        description: "Save or replace one header or footer for a site. kind=header|footer. html must be a real header: <header class=\"site-nav\"> with <nav class=\"primary-nav nav-links nav-links-desktop\"> (not a div of links) and <details class=\"mobile-menu\">, OR the canonical mh-* header (mh-nav + mh-burger + mh-mobile-menu). css = only the rules for that block, including the mobile @media. Pass id to update. Same name updates the existing piece.",
        inputSchema: {
            type: "object",
            required: ["siteId", "kind", "html"],
            properties: {
                siteId: { type: "string" },
                kind: { type: "string", enum: ["header", "footer"] },
                name: { type: "string" },
                id: { type: "string" },
                html: { type: "string" },
                css: { type: "string" },
            },
        },
        handler: (c, a) => c.put(`/studio/sites/${seg(a.siteId, "siteId")}/chrome`, {
            kind: a.kind,
            name: a.name,
            id: a.id,
            html: a.html,
            css: a.css,
        }),
    },
    {
        name: "meiliot_studio_chrome_delete",
        description: "Delete one saved header or footer. Required: siteId, kind, id.",
        inputSchema: {
            type: "object",
            required: ["siteId", "kind", "id"],
            properties: {
                siteId: { type: "string" },
                kind: { type: "string", enum: ["header", "footer"] },
                id: { type: "string" },
            },
        },
        handler: (c, a) => c.put(`/studio/sites/${seg(a.siteId, "siteId")}/chrome`, {
            kind: a.kind,
            id: a.id,
            delete: true,
        }),
    },
    {
        name: "meiliot_blog_posts_list",
        description: "List dynamic blog posts for a Studio site. Published posts are served at https://{site}.meiliot.com/blog/{slug}. A listing page needs <section data-meiliot-blog-carousel=\"1\" data-meiliot-blog-limit=\"12\"></section>.",
        inputSchema: {
            type: "object",
            required: ["studio_subdomain_id"],
            properties: { studio_subdomain_id: { type: "string" } },
        },
        handler: (c, a) => c.get("/studio/blog", { studio_subdomain_id: str(a.studio_subdomain_id) }),
    },
    {
        name: "meiliot_blog_posts_get",
        description: "Get one dynamic blog post, including public_url when published",
        inputSchema: {
            type: "object",
            required: ["id"],
            properties: { id: { type: "string" } },
        },
        handler: (c, a) => c.get(`/studio/blog/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_blog_posts_create",
        description: "Create a dynamic blog post on a Studio site. Required: studio_subdomain_id, title, body_html. Set published=true so https://{site}.meiliot.com/blog/{slug} works. body_html is the article HTML (headings, paragraphs), not a full landing page. Then add the carousel embed on a published Studio page.",
        inputSchema: {
            type: "object",
            required: ["studio_subdomain_id", "title", "body_html"],
            properties: {
                studio_subdomain_id: { type: "string" },
                title: { type: "string" },
                slug: { type: "string" },
                excerpt: { type: "string" },
                body_html: { type: "string" },
                body_css: { type: "string" },
                cover_image_url: { type: "string", description: "http(s) URL" },
                published: { type: "boolean" },
            },
        },
        handler: (c, a) => c.post("/studio/blog", mergedBody(a, "body")),
    },
    {
        name: "meiliot_blog_posts_update",
        description: "Update a dynamic blog post. Set published=true to make it public.",
        inputSchema: {
            type: "object",
            required: ["id"],
            properties: {
                id: { type: "string" },
                title: { type: "string" },
                slug: { type: "string" },
                excerpt: { type: "string" },
                body_html: { type: "string" },
                body_css: { type: "string" },
                cover_image_url: { type: "string" },
                published: { type: "boolean" },
            },
        },
        handler: (c, a) => c.patch(`/studio/blog/${seg(a.id, "id")}`, mergedBody(a, "patch", ["id"])),
    },
    {
        name: "meiliot_blog_posts_delete",
        description: "Delete a dynamic blog post",
        inputSchema: {
            type: "object",
            required: ["id"],
            properties: { id: { type: "string" } },
        },
        handler: (c, a) => c.delete(`/studio/blog/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_analytics_get",
        description: "Campaign analytics aggregates",
        inputSchema: {
            type: "object",
            properties: {
                dateRange: {
                    type: "string",
                    description: "7d | 30d | 90d | all",
                },
            },
        },
        handler: (c, a) => c.get("/analytics", { dateRange: str(a.dateRange) || "all" }),
    },
    {
        name: "meiliot_invoices_list",
        description: "List store invoices",
        inputSchema: {
            type: "object",
            properties: { limit: { type: "string" }, origin: { type: "string" } },
        },
        handler: (c, a) => c.get("/invoices", { limit: str(a.limit), origin: str(a.origin) }),
    },
    {
        name: "meiliot_invoices_create",
        description: "Create a manual store invoice. Required: buyer_email and lines. payment_mode is payment_link (default) or already_paid.",
        inputSchema: {
            type: "object",
            properties: {
                buyer_email: { type: "string" },
                buyer_contact_id: { type: "string" },
                payment_mode: { type: "string", enum: ["payment_link", "already_paid"] },
                customer_type: { type: "string", enum: ["b2b", "b2c"] },
                invoice_date: { type: "string", description: "YYYY-MM-DD" },
                billing_address: {
                    type: "object",
                    properties: {
                        line1: { type: "string" },
                        line2: { type: "string" },
                        city: { type: "string" },
                        postal_code: { type: "string" },
                        state: { type: "string" },
                        country: { type: "string", description: "Two-letter country code" },
                    },
                },
                lines: {
                    type: "array",
                    description: "Invoice lines (at least one)",
                    items: {
                        type: "object",
                        properties: {
                            description: { type: "string" },
                            quantity: { type: "number" },
                            unit_ht_cents: { type: "integer", description: "Unit price excl. tax, in cents" },
                            unit_ht_euros: { type: "number" },
                            vat_rate: { type: "number" },
                            product_type: { type: "string" },
                        },
                    },
                },
            },
            required: ["buyer_email", "lines"],
        },
        handler: (c, a) => c.post("/invoices", mergedBody(a, "body")),
    },
    {
        name: "meiliot_webhooks_list",
        description: "List webhooks",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/webhooks"),
    },
    {
        name: "meiliot_webhooks_create",
        description: "Register a webhook URL that receives Meiliot events. Required: url and events. The signing secret is returned once, in the response.",
        inputSchema: {
            type: "object",
            properties: {
                url: { type: "string", description: "HTTPS endpoint" },
                events: {
                    type: "array",
                    items: {
                        type: "string",
                        enum: [
                            "form.submission.created",
                            "calendar.booking.created",
                            "list.contact.added",
                            "crm.contact.created",
                            "crm.contact.qualified",
                            "crm.followup.created",
                            "crm.import.completed",
                            "workflow.execution.started",
                            "workflow.execution.completed",
                            "store.order.paid",
                            "campaign.sent",
                            "contact.unsubscribed",
                        ],
                    },
                },
                description: { type: "string" },
                enabled: { type: "boolean" },
            },
            required: ["url", "events"],
        },
        handler: (c, a) => c.post("/webhooks", mergedBody(a, "body")),
    },
    {
        name: "meiliot_webhooks_delete",
        description: "Delete webhook",
        inputSchema: {
            type: "object",
            properties: { id: { type: "string" } },
            required: ["id"],
        },
        handler: (c, a) => c.delete(`/webhooks/${seg(a.id, "id")}`),
    },
    {
        name: "meiliot_fulfillment_search",
        description: "Search CJ, Printful or AliExpress catalog. Required: provider, token, query.",
        inputSchema: {
            type: "object",
            properties: {
                provider: { type: "string", enum: ["cj", "printful", "aliexpress"] },
                token: { type: "string" },
                query: { type: "string" },
            },
            required: ["provider", "token"],
        },
        handler: (c, a) => c.post("/fulfillment/search", a),
    },
    {
        name: "meiliot_fulfillment_import",
        description: "Import a supplier product into the Meiliot store. AliExpress: pass a product URL/ID to import ALL SKUs as variations. Options: subdomainId (publishing domain), margin (selling price = supplier cost × margin, default 3), publish (active instead of draft).",
        inputSchema: {
            type: "object",
            properties: {
                provider: { type: "string", enum: ["cj", "printful", "aliexpress"] },
                title: { type: "string" },
                externalId: { type: "string" },
                imageUrl: { type: "string" },
                priceCents: { type: "number" },
                currency: { type: "string" },
                subdomainId: { type: "string", description: "studio_subdomain_id from meiliot_studio_sites_list" },
                margin: { type: "number", description: "Price multiplier (e.g. 3)" },
                publish: { type: "boolean" },
            },
            required: ["provider", "title", "externalId"],
        },
        handler: (c, a) => c.post("/fulfillment/import", a),
    },
    {
        name: "meiliot_sites_config_get",
        description: "Get a site's popup and cookie-banner config. Required: siteId (studio_subdomain_id from meiliot_studio_sites_list).",
        inputSchema: {
            type: "object",
            properties: { siteId: { type: "string" } },
            required: ["siteId"],
        },
        handler: (c, a) => c.get(`/studio/sites/${seg(a.siteId, "siteId")}/config`),
    },
    {
        name: "meiliot_sites_popup_set",
        description: "Set the site-wide marketing popup (studio_subdomains.site_popup_config). Pass null to disable. Config: { enabled: true, html?, css?, trigger: 'delay'|'exit'|'scroll', delaySeconds?, scrollPercent?, frequency: 'always'|'once', title?, message?, ctaLabel?, ctaUrl? }. Required: siteId.",
        inputSchema: {
            type: "object",
            properties: {
                siteId: { type: "string" },
                config: { type: ["object", "null"] },
            },
            required: ["siteId", "config"],
        },
        handler: (c, a) => c.patch(`/studio/sites/${seg(a.siteId, "siteId")}/config`, {
            site_popup_config: a.config ?? null,
        }),
    },
    {
        name: "meiliot_sites_cookies_set",
        description: "Set the cookie consent banner (studio_subdomains.cookie_consent_config). Pass null to disable. Config: { enabled: true, position: 'bottom'|'top'|'bottom-left'|'bottom-right', title?, message?, acceptLabel?, declineLabel?, policyUrl?, theme? }. Required: siteId.",
        inputSchema: {
            type: "object",
            properties: {
                siteId: { type: "string" },
                config: { type: ["object", "null"] },
            },
            required: ["siteId", "config"],
        },
        handler: (c, a) => c.patch(`/studio/sites/${seg(a.siteId, "siteId")}/config`, {
            cookie_consent_config: a.config ?? null,
        }),
    },
    {
        name: "meiliot_fulfillment_order",
        description: "Create or track a CJ, Printful or AliExpress order. Required: provider, token. Tracking: action=tracking and externalOrderId. Create: confirm=true, externalVariantId, recipient.",
        inputSchema: {
            type: "object",
            properties: {
                provider: { type: "string", enum: ["cj", "printful", "aliexpress"] },
                token: { type: "string" },
                action: { type: "string" },
                confirm: { type: "boolean" },
                externalOrderId: { type: "string" },
                externalVariantId: { type: "string" },
                quantity: { type: "number" },
                shopId: { type: "string" },
                recipient: { type: "object" },
            },
            required: ["provider", "token"],
        },
        handler: (c, a) => c.post("/fulfillment/orders", a),
    },
    // --- CRM (module optionnel) ---
    {
        name: "meiliot_crm_contacts_list",
        description: "List B2B CRM prospects with phone, company and qualification tags. Filters: q (search), tag, qualification, status, limit.",
        inputSchema: {
            type: "object",
            properties: {
                q: { type: "string" },
                tag: { type: "string" },
                qualification: { type: "string" },
                status: { type: "string" },
                limit: { type: "number" },
            },
        },
        handler: (c, a) => c.get("/crm/contacts", { ...a }),
    },
    {
        name: "meiliot_crm_contacts_get",
        description: "Get one CRM prospect by id, with its tags.",
        inputSchema: {
            type: "object",
            properties: { contact_id: { type: "string", description: "CRM contact UUID" } },
            required: ["contact_id"],
        },
        handler: (c, a) => c.get(`/crm/contacts/${seg(a.contact_id, "contact_id")}`),
    },
    {
        name: "meiliot_crm_contacts_create",
        description: "Add one prospect to the CRM. At least one channel is required: email, phone, sms, instagram or linkedin. Optional company, first_name, last_name, job_title, website, source, notes, qualification, status, tags, call_frequency_days, email_frequency_days. Schedules follow-ups on the available channels automatically.",
        inputSchema: {
            type: "object",
            properties: {
                email: { type: "string" },
                company: { type: "string" },
                first_name: { type: "string" },
                last_name: { type: "string" },
                phone: { type: "string" },
                sms: { type: "string" },
                instagram: { type: "string" },
                job_title: { type: "string" },
                website: { type: "string" },
                linkedin: { type: "string" },
                source: { type: "string" },
                notes: { type: "string" },
                qualification: { type: "string" },
                status: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
                call_frequency_days: { type: "number" },
                email_frequency_days: { type: "number" },
            },
        },
        handler: (c, a) => c.post("/crm/contacts", mergedBody(a, "body")),
    },
    {
        name: "meiliot_crm_contacts_update",
        description: "Update a CRM prospect (partial). Use tags to replace all tag labels.",
        inputSchema: {
            type: "object",
            properties: {
                contact_id: { type: "string" },
                company: { type: "string" },
                first_name: { type: "string" },
                last_name: { type: "string" },
                phone: { type: "string" },
                sms: { type: "string" },
                instagram: { type: "string" },
                email: { type: "string" },
                job_title: { type: "string" },
                website: { type: "string" },
                linkedin: { type: "string" },
                notes: { type: "string" },
                qualification: { type: "string" },
                status: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
                call_frequency_days: { type: "number" },
                email_frequency_days: { type: "number" },
            },
            required: ["contact_id"],
        },
        handler: (c, a) => {
            const { contact_id, ...body } = a;
            return c.patch(`/crm/contacts/${seg(contact_id, "contact_id")}`, body);
        },
    },
    {
        name: "meiliot_crm_qualify",
        description: "Qualify a prospect after a call: qualification new/called/interested/not_interested/customer/lost, optional status and tags.",
        inputSchema: {
            type: "object",
            properties: {
                contact_id: { type: "string" },
                qualification: {
                    type: "string",
                    enum: ["new", "called", "interested", "not_interested", "customer", "lost"],
                },
                status: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
            },
            required: ["contact_id", "qualification"],
        },
        handler: (c, a) => {
            const { contact_id, ...body } = a;
            return c.post(`/crm/contacts/${seg(contact_id, "contact_id")}/qualify`, body);
        },
    },
    {
        name: "meiliot_crm_activity_add",
        description: "Log an interaction on a CRM prospect. Types: call, email_sent, email_received, sms_sent, instagram_message, linkedin_message, note, meeting_booked, meeting_done, status_change, import.",
        inputSchema: {
            type: "object",
            properties: {
                contact_id: { type: "string" },
                type: {
                    type: "string",
                    enum: ["call", "email_sent", "email_received", "sms_sent", "instagram_message", "linkedin_message", "note", "meeting_booked", "meeting_done", "status_change", "import"],
                },
                direction: { type: "string", enum: ["inbound", "outbound"] },
                subject: { type: "string" },
                body: { type: "string" },
            },
            required: ["contact_id", "type"],
        },
        handler: (c, a) => {
            const { contact_id, ...payload } = a;
            return c.post(`/crm/contacts/${seg(contact_id, "contact_id")}/activities`, payload);
        },
    },
    {
        name: "meiliot_crm_followups_list",
        description: "List CRM follow-ups by due date (optional status: pending, done, snoozed, cancelled).",
        inputSchema: {
            type: "object",
            properties: { status: { type: "string" } },
        },
        handler: (c, a) => c.get("/crm/followups", { ...a }),
    },
    {
        name: "meiliot_crm_followups_schedule",
        description: "Schedule a phone reminder or an automatic email follow-up for a prospect. Emails are sent automatically: up to 3, spaced by the contact email frequency, stopping on reply, meeting, unsubscribe or a closed status.",
        inputSchema: {
            type: "object",
            properties: {
                contact_id: { type: "string" },
                channel: { type: "string", enum: ["phone", "email", "sms", "instagram", "linkedin"] },
                due_at: { type: "string", description: "ISO 8601 date-time" },
                note: { type: "string" },
            },
            required: ["contact_id", "channel", "due_at"],
        },
        handler: (c, a) => c.post("/crm/followups", mergedBody(a, "body")),
    },
    {
        name: "meiliot_crm_scripts_list",
        description: "List editable call scripts with merge tags ({{company}}, {{first_name}}, {{last_name}}, {{phone}}, {{email}}).",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/crm/scripts"),
    },
    {
        name: "meiliot_crm_availability_get",
        description: "Get available visio slots for a Meiliot calendar on a date (YYYY-MM-DD), excluding Google Calendar busy times. Optional offer_id.",
        inputSchema: {
            type: "object",
            properties: {
                calendar_id: { type: "string" },
                date: { type: "string" },
                offer_id: { type: "string" },
            },
            required: ["calendar_id", "date"],
        },
        handler: (c, a) => c.get("/crm/availability", {
            calendar_id: str(a.calendar_id),
            date: str(a.date),
            offer_id: str(a.offer_id),
        }),
    },
    {
        name: "meiliot_crm_meeting_book",
        description: "Book a Google Meet visio with a prospect. Requires contact_id, start_time and end_time (ISO 8601). Optional calendar_id and offer_id (first active offer used by default); provider google_meet (default) or manual.",
        inputSchema: {
            type: "object",
            properties: {
                contact_id: { type: "string" },
                start_time: { type: "string" },
                end_time: { type: "string" },
                calendar_id: { type: "string" },
                offer_id: { type: "string" },
                provider: { type: "string", enum: ["google_meet", "manual"] },
            },
            required: ["contact_id", "start_time", "end_time"],
        },
        handler: (c, a) => c.post("/crm/meetings", mergedBody(a, "body")),
    },
    {
        name: "meiliot_crm_import_prospects",
        description: "Add prospects to the CRM from a CSV or XLSX file. Pass csv (raw text) or xlsx_base64 (base64 file). Optional list_id adds them to a Meiliot contact list too, tags applies to all rows, dry_run previews without writing. Max 5 MB / 5000 rows.",
        inputSchema: {
            type: "object",
            properties: {
                csv: { type: "string", description: "Raw CSV content" },
                xlsx_base64: { type: "string", description: "XLSX file encoded in base64" },
                file_name: { type: "string" },
                list_id: { type: "string" },
                tags: { type: "array", items: { type: "string" } },
                column_mapping: { type: "object", additionalProperties: { type: "string" } },
                dry_run: { type: "boolean" },
            },
        },
        handler: async (c, a) => {
            const csv = str(a.csv);
            const content = csv ?? str(a.xlsx_base64);
            if (!content)
                throw new Error("Provide csv or xlsx_base64");
            return c.post("/crm/import", {
                format: csv ? "csv" : "xlsx",
                content,
                file_name: str(a.file_name) ?? null,
                list_id: str(a.list_id),
                tags: Array.isArray(a.tags) ? a.tags : undefined,
                column_mapping: a.column_mapping ?? undefined,
                dry_run: a.dry_run === true,
            });
        },
    },
    {
        name: "meiliot_crm_import_get",
        description: "Get the detailed report of a CRM import batch by id.",
        inputSchema: {
            type: "object",
            properties: { batch_id: { type: "string" } },
            required: ["batch_id"],
        },
        handler: (c, a) => c.get(`/crm/imports/${seg(a.batch_id, "batch_id")}`),
    },
    {
        name: "meiliot_crm_contacts_export",
        description: "Export CRM prospects as CSV text or base64 XLSX. Optional q, tag, qualification, status filters. Format defaults to csv.",
        inputSchema: {
            type: "object",
            properties: {
                format: { type: "string", enum: ["csv", "xlsx"] },
                q: { type: "string" },
                tag: { type: "string" },
                qualification: { type: "string" },
                status: { type: "string" },
            },
        },
        handler: (c, a) => c.get("/crm/export", {
            format: str(a.format) ?? "csv",
            q: str(a.q),
            tag: str(a.tag),
            qualification: str(a.qualification),
            status: str(a.status),
        }),
    },
    {
        name: "meiliot_crm_import_template",
        description: "Get the expected CSV/XLSX column template before asking a user for a prospect file. Returns { format, filename, content }.",
        inputSchema: {
            type: "object",
            properties: { format: { type: "string", enum: ["csv", "xlsx"] } },
        },
        handler: (c, a) => c.get("/crm/import-template", { format: str(a.format) ?? "csv" }),
    },
    {
        name: "meiliot_ordering_get",
        description: "Online ordering (click and collect and delivery for restaurants and shops): settings, products that can be ordered, what is still missing (todo), the order page URL and the HTML block to paste on a Studio page (embed.studio_html). Read it before meiliot_ordering_setup.",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/ordering"),
    },
    {
        name: "meiliot_ordering_setup",
        description: "Set up or change online ordering. Only the fields you send change, but a list you send (hours, zones, option_groups, upsells, rewards) replaces the whole list: start from meiliot_ordering_get. First call: shop_name, address, business_type. All *_cents are integers in cents. To let customers order on a Studio page, paste embed.studio_html from the answer; colours come from theme or from data-accent, data-background, data-text, data-radius, data-font on that div.",
        inputSchema: {
            type: "object",
            properties: {
                enabled: { type: "boolean", description: "Turn the integration on or off" },
                paused: { type: "boolean", description: "Temporarily stop or resume new orders" },
                shop_name: { type: "string" },
                business_type: { type: "string", enum: ["restaurant", "shop"] },
                address: { type: "string", description: "Address of the first location" },
                phone: { type: "string" },
                site_id: { type: "string", description: "Studio site (studio_subdomain_id) whose address hosts the order page" },
                payment_online: { type: "boolean", description: "Needs Stripe connected by the owner" },
                payment_onsite: { type: "boolean" },
                auto_accept: { type: "boolean", description: "false: each order must be accepted by the store" },
                min_order_cents: { type: "integer" },
                tips: { type: "boolean" },
                sms: { type: "boolean", description: "Needs Twilio connected by the owner" },
                terms_url: { type: "string" },
                review_url: { type: "string" },
                delivery_vat_rate: { type: "number", description: "VAT percent on delivery fees. null: pro rata of the items" },
                theme: {
                    type: "object",
                    properties: {
                        accent: { type: "string", description: "#rrggbb" },
                        background: { type: "string" },
                        text: { type: "string" },
                        radius: { type: "integer" },
                        font: { type: "string" },
                        logo_url: { type: "string" },
                        cover_url: { type: "string" },
                    },
                },
                featured_product_ids: { type: "array", items: { type: "string" } },
                option_groups: {
                    type: "array",
                    description: "Sauces, cooking, extras. product_ids empty: offered on every product.",
                    items: {
                        type: "object",
                        required: ["name", "choices"],
                        properties: {
                            id: { type: "string", description: "Keep the id of an existing group" },
                            name: { type: "string" },
                            required: { type: "boolean" },
                            multiple: { type: "boolean" },
                            max: { type: "integer", description: "Maximum choices when multiple" },
                            free: { type: "integer", description: "Number of choices included in the price" },
                            product_ids: { type: "array", items: { type: "string" } },
                            choices: {
                                type: "array",
                                items: {
                                    type: "object",
                                    required: ["name", "cents"],
                                    properties: {
                                        id: { type: "string" },
                                        name: { type: "string" },
                                        cents: { type: "integer" },
                                        vat_rate: { type: "number", description: "Only if it differs from the product, e.g. 20 for alcohol" },
                                        included_cents: { type: "integer", description: "Share of the product price taxed at vat_rate (drink in a set menu)" },
                                    },
                                },
                            },
                        },
                    },
                },
                upsells: {
                    type: "array",
                    description: "Suggestions shown in the cart. when_product_ids empty: with every order.",
                    items: {
                        type: "object",
                        required: ["title", "product_ids"],
                        properties: {
                            title: { type: "string" },
                            product_ids: { type: "array", items: { type: "string" } },
                            when_product_ids: { type: "array", items: { type: "string" } },
                        },
                    },
                },
                loyalty: {
                    type: "object",
                    properties: {
                        enabled: { type: "boolean" },
                        points_per_unit: { type: "integer", description: "Points per euro spent" },
                        rewards: {
                            type: "array",
                            items: {
                                type: "object",
                                required: ["name", "points"],
                                properties: {
                                    name: { type: "string" },
                                    points: { type: "integer" },
                                    cents: { type: "integer", description: "Discount, when product_id is empty" },
                                    product_id: { type: "string", description: "Free product" },
                                },
                            },
                        },
                    },
                },
                locations: {
                    type: "array",
                    description: "With id: changes that location. Without id: adds one (name and address required). Others are kept.",
                    items: {
                        type: "object",
                        properties: {
                            id: { type: "string" },
                            name: { type: "string" },
                            address: { type: "string" },
                            phone: { type: "string" },
                            instructions: { type: "string" },
                            notify_email: { type: "string" },
                            slot_capacity: { type: "integer", description: "Pickup orders per time slot" },
                            excluded_product_ids: { type: "array", items: { type: "string" } },
                            pickup_enabled: { type: "boolean" },
                            delivery_enabled: { type: "boolean", description: "Needs at least one zone" },
                            calendar: {
                                type: "object",
                                properties: {
                                    timezone: { type: "string" },
                                    slot_minutes: { type: "integer" },
                                    notice_minutes: { type: "integer", description: "Preparation time" },
                                    window_days: { type: "integer", description: "How many days ahead customers can order" },
                                    hours: {
                                        type: "array",
                                        items: {
                                            type: "object",
                                            required: ["day", "start", "end"],
                                            properties: {
                                                day: { type: "integer", description: "0 Sunday to 6 Saturday" },
                                                start: { type: "string", description: "HH:MM" },
                                                end: { type: "string" },
                                            },
                                        },
                                    },
                                },
                            },
                            delivery: {
                                type: "object",
                                properties: {
                                    slot_minutes: { type: "integer" },
                                    capacity: { type: "integer", description: "Deliveries per time slot" },
                                    hours: { type: "array", items: { type: "object" }, description: "Same format as calendar.hours. null: same hours as pickup" },
                                    zones: {
                                        type: "array",
                                        items: {
                                            type: "object",
                                            required: ["kind"],
                                            properties: {
                                                name: { type: "string" },
                                                kind: { type: "string", enum: ["radius", "postcodes"] },
                                                radius_km: { type: "number" },
                                                postcodes: { type: "array", items: { type: "string" } },
                                                fee_cents: { type: "integer" },
                                                min_order_cents: { type: "integer" },
                                                free_from_cents: { type: "integer" },
                                                minutes: { type: "integer", description: "Travel time" },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
        handler: (c, a) => c.patch("/ordering", a),
    },
    {
        name: "meiliot_ordering_menu_list",
        description: "Order menu: VAT rate, allergens, stock and sold-out state of each product and extra.",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/ordering/menu"),
    },
    {
        name: "meiliot_ordering_menu_update",
        description: "Set VAT, allergens, stock or sold-out state for several products or extras at once. VAT is the seller's responsibility: ask when a rate is not obvious (in France, prepared food to eat now is usually 10, alcohol 20, packaged food to keep 5.5).",
        inputSchema: {
            type: "object",
            required: ["items"],
            properties: {
                items: {
                    type: "array",
                    items: {
                        type: "object",
                        properties: {
                            product_id: { type: "string" },
                            choice_id: { type: "string", description: "An extra, instead of product_id" },
                            vat_rate: { type: "number", description: "Percent, products only. null: default rate of the store" },
                            allergens: {
                                type: "array",
                                items: {
                                    type: "string",
                                    enum: ["gluten", "crustaceans", "eggs", "fish", "peanuts", "soy", "milk", "nuts", "celery", "mustard", "sesame", "sulphites", "lupin", "molluscs"],
                                },
                            },
                            stock: { type: "integer", description: "null: not tracked" },
                            sold_out: { type: "string", enum: ["today", "always", "no"] },
                            location_id: { type: "string", description: "Limits sold_out to one location" },
                        },
                    },
                },
            },
        },
        handler: (c, a) => c.patch("/ordering/menu", { items: a.items }),
    },
    {
        name: "meiliot_ordering_orders_list",
        description: "Pickup and delivery orders to handle, or finished ones with view=closed. Returns ids, items, times and customers.",
        inputSchema: {
            type: "object",
            properties: {
                view: { type: "string", enum: ["open", "closed"] },
                q: { type: "string", description: "Customer name, email, phone, order number or pickup code" },
                location_id: { type: "string" },
            },
        },
        handler: (c, a) => c.get("/ordering/orders", { view: str(a.view), q: str(a.q), location_id: str(a.location_id) }),
    },
    {
        name: "meiliot_ordering_order_update",
        description: "Act on one order. confirmed accepts it, then preparing, ready, on_the_way (delivery), collected or delivered; no_show or failed closes it. eta changes the announced time (minutes). cancel and refund give the money back. The customer is notified by email.",
        inputSchema: {
            type: "object",
            required: ["id", "action"],
            properties: {
                id: { type: "string", description: "Order id from meiliot_ordering_orders_list" },
                action: {
                    type: "string",
                    enum: ["confirmed", "preparing", "ready", "on_the_way", "collected", "delivered", "no_show", "failed", "eta", "courier", "remove_item", "refund", "cancel", "resend"],
                },
                minutes: { type: "integer", description: "For confirmed and eta: ready or delivered in this many minutes" },
                paid_with: { type: "string", enum: ["cash", "card", "voucher"] },
                reason: { type: "string", description: "Told to the customer on cancel" },
                courier_id: { type: "string" },
                index: { type: "integer", description: "remove_item: position of the item in the order, from 0" },
                quantity: { type: "integer", description: "remove_item: how many to remove" },
                amount_cents: { type: "integer", description: "refund: partial amount. Empty: the whole order" },
                delivery: { type: "boolean", description: "refund: only the delivery fee" },
            },
        },
        handler: (c, a) => c.post(`/ordering/orders/${seg(a.id, "id")}`, mergedBody(a, "body", ["id"])),
    },
    {
        name: "meiliot_ordering_couriers_list",
        description: "Couriers of the store, with the personal link each one opens on their phone.",
        inputSchema: { type: "object", properties: {} },
        handler: (c) => c.get("/ordering/couriers"),
    },
    {
        name: "meiliot_ordering_couriers_update",
        description: "Add a courier (name), change one (id and name), replace a lost link (new_link) or remove one (id and remove).",
        inputSchema: {
            type: "object",
            properties: {
                id: { type: "string" },
                name: { type: "string" },
                phone: { type: "string" },
                new_link: { type: "boolean" },
                remove: { type: "boolean" },
            },
        },
        handler: (c, a) => c.post("/ordering/couriers", a),
    },
    {
        name: "meiliot_ordering_stats_get",
        description: "Online ordering statistics: revenue, lateness, preparation time, best sellers, busiest hours, ratings.",
        inputSchema: {
            type: "object",
            properties: {
                days: { type: "string", enum: ["7", "30", "90"] },
                location_id: { type: "string" },
            },
        },
        handler: (c, a) => c.get("/ordering/stats", { days: str(a.days), location_id: str(a.location_id) }),
    },
];
