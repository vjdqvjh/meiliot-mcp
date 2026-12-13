# meiliot-mcp

Serveur [MCP](https://modelcontextprotocol.io) **stdio** pour [Meiliot](https://www.meiliot.com).

Tous les tools appellent uniquement la Public API `/api/v1` avec un **Bearer token** utilisateur (pas de cookie, pas de service-role).

- Doc API : [docs.meiliot.com / PUBLIC-API](https://www.meiliot.com/dashboard/developers) · OpenAPI `GET /api/v1/openapi`
- Repo : https://github.com/vjdqvjh/meiliot-mcp

## Install rapide (Cursor)

Dans Cursor → Settings → MCP, ou fichier `mcp.json` :

```json
{
  "mcpServers": {
    "meiliot": {
      "command": "npx",
      "args": ["-y", "github:vjdqvjh/meiliot-mcp"],
      "env": {
        "MEILIOT_API_TOKEN": "YOUR_64_HEX_TOKEN",
        "MEILIOT_BASE_URL": "https://www.meiliot.com"
      }
    }
  }
}
```

Le token se crée dans **Meiliot → Settings → API Token**.

### Variantes

```bash
# Clone + install local
git clone https://github.com/vjdqvjh/meiliot-mcp.git
cd meiliot-mcp
npm install
npm start
```

```json
{
  "command": "node",
  "args": ["/chemin/absolu/meiliot-mcp/dist/index.js"],
  "env": {
    "MEILIOT_API_TOKEN": "…",
    "MEILIOT_BASE_URL": "https://www.meiliot.com"
  }
}
```

En local contre un serveur de dev Meiliot : `MEILIOT_BASE_URL=http://localhost:3000`.

## Variables d’environnement

| Var | Requis | Défaut |
|-----|--------|--------|
| `MEILIOT_API_TOKEN` | oui | — |
| `MEILIOT_BASE_URL` | non | `https://www.meiliot.com` |

## Prérequis

- Node.js **18+**
- Compte Meiliot + jeton API (64 hex)

## Tools (aperçu)

| Domaine | Tools |
|---------|--------|
| Compte | `meiliot_get_me`, `meiliot_get_ai_context`, `meiliot_*_business_context` |
| Emails | `meiliot_send_email`, `meiliot_emails_quota`, `meiliot_templates_*` |
| Produits | `meiliot_products_*` |
| Forms / calendars | `meiliot_forms_*`, `meiliot_calendars_*` |
| Online ordering (click and collect, delivery) | `meiliot_ordering_*` |
| Lists | `meiliot_lists_*` |
| CRM (plugin optionnel) | `meiliot_crm_contacts_*`, `meiliot_crm_qualify`, `meiliot_crm_activity_add`, `meiliot_crm_followups_*`, `meiliot_crm_scripts_list`, `meiliot_crm_availability_get`, `meiliot_crm_meeting_book`, `meiliot_crm_import_prospects`, `meiliot_crm_import_get`, `meiliot_crm_contacts_export`, `meiliot_crm_import_template` |
| Workflows | `meiliot_workflows_*` |
| Funnels / Studio | `meiliot_funnels_*`, `meiliot_studio_*` |
| Analytics / invoices / webhooks | `meiliot_analytics_get`, `meiliot_invoices_*`, `meiliot_webhooks_*` |

Resources : `meiliot://openapi` → snapshot OpenAPI ; `meiliot://crm/import-template.csv` et `meiliot://crm/import-template.xlsx` → colonnes attendues pour importer des prospects.

### Ajouter des prospects depuis un fichier (ChatGPT / Claude)

1. Récupérer le modèle : `meiliot_crm_import_template` (ou la ressource `meiliot://crm/import-template.csv`).
2. Appeler `meiliot_crm_import_prospects` avec `csv` (texte brut), `xlsx_base64` (fichier encodé) ou `file_path` (MCP local uniquement).
3. Utiliser `dry_run: true` pour prévisualiser, puis relancer sans `dry_run` pour écrire.
4. `list_id` ajoute aussi les prospects à une liste Meiliot existante ; `tags` applique des tags CRM à toute la ligne.
5. `meiliot_crm_import_get` lit le rapport détaillé (lignes créées/mises à jour/ignorées, erreurs).

## Développement

```bash
npm install
npm run build
npm run dev
```

## Sécurité

- Le token donne un accès **complet** au compte (comme l’API publique).
- Ce serveur local ne demande pas de confirmation avant un envoi : laissez votre client demander votre accord pour `meiliot_send_email`, `meiliot_campaigns_send`, `meiliot_workflows_trigger` et `meiliot_fulfillment_order`. Le serveur distant (`https://www.meiliot.com/mcp`) propose des droits séparés, une confirmation et une déconnexion.
- `file_path` lit un fichier de cet ordinateur. Cette option n'existe pas sur le serveur distant.
- Ne jamais committer `MEILIOT_API_TOKEN`.
- Les quotas plan (emails, workflows, forms, landings, contacts…) sont appliqués côté API.

## Licence

MIT
