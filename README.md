# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Firestore cache synchronization

The administrative user directory and affiliation requests use local IndexedDB caches and load records in pages. On the Firebase Spark plan, deploy Firestore rules and indexes only:

```sh
firebase deploy --only firestore
```

Cloud Functions are not included in the Spark deployment configuration because publishing them requires the Blaze plan and provisions Artifact Registry. Without those server triggers, the cache does not have a server-maintained change feed; cached user and contact lists may not immediately reflect changes made elsewhere. Affiliation requests subscribe to the first 20 pending records while the dialog is open; further page-limited listeners are attached only as the user scrolls. Direct messages cache fetched history and load newer messages separately.

Comment creation is authorized directly by Firestore rules. Sending bulk reminders and deleting a conversation for all participants require server-side Functions and are unavailable on Spark; users can still hide a conversation for themselves.

## Notificações push

Para notificações de mensagens diretas, configure `VITE_FIREBASE_VAPID_KEY` no build e a credencial Admin `FIREBASE_SERVICE_ACCOUNT_JSON` no ambiente da Vercel, com permissão para enviar mensagens pelo Firebase Cloud Messaging. A permissão de notificações só é solicitada quando o app está instalado como PWA. O envio é feito pela rota serverless `/api/notify-direct-message`, sem Cloud Functions; a mensagem, a contagem de não lidas e o aviso dentro do app são gravados juntos no Firestore.

Publique as regras gratuitas com `firebase deploy --only firestore:rules` e faça um deploy da aplicação na Vercel. A instalação do PWA e a splash screen continuam usando o ícone configurado no manifesto, conforme o comportamento do sistema operacional; após iniciar a página, o app mostra o loading sem logo.
