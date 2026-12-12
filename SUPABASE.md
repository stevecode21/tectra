# Bandeja web de Tectra

La portada, el mapa, la consulta de contratos y los archivos del corte de SECOP II son públicos. La bandeja es independiente. Los cambios de un funcionario no modifican el corte público.

## Componentes

- Vercel publica `dist` y dirige `/api/*` a la función `tectra` mediante [middleware.js](middleware.js). El navegador usa el mismo dominio para la aplicación y la sesión.
- [Supabase Auth](https://supabase.com/docs/guides/auth/sessions) comprueba las credenciales. La función solo entrega una cookie de sesión `Secure`, `HttpOnly` y `SameSite=Strict` por hasta una hora. Para leer datos se verifica el token con Auth, la sesión activa y la membresía. Crear una cuenta en Auth no otorga acceso por sí solo.
- La [migración de PostgreSQL](supabase/migrations/20261212000100_bandeja.sql) separa los expedientes por entidad. Las tablas tienen RLS y los roles del navegador carecen de permisos directos. Una versión por entidad protege los saldos y evita que dos operaciones sobre la misma versión se confirmen a la vez.
- [Storage](https://supabase.com/docs/guides/storage/buckets/fundamentals) guarda los originales en el bucket privado `tectra`. El servidor comprueba que el archivo está vinculado a un expediente de esa entidad antes de enviarlo. Un conflicto de versión descarta la copia recién subida. Si se pierde la respuesta de la base, se conserva el archivo para poder reconciliarlo.
- El [motor de contraste](server/operations.mjs) y el corte de SECOP II se comparten con el servidor del Mac. No se sincronizan las bases, los documentos ni las cuentas entre los dos entornos.

## Implementación

En un proyecto de Supabase vacío, ejecutar una vez el SQL de la migración en SQL Editor. Si se usa el historial de migraciones de la CLI, aplicar con `supabase db push` y omitir el paso del editor. Verificar el destino antes de aplicar. Para un proyecto nuevo, ajustar el destino de la reescritura en `middleware.js` y definir `TECTRA_ORIGIN` con el origen HTTPS del sitio, sin barra final. El origen predeterminado es `https://tectra-mu.vercel.app`.

Con la CLI de Supabase autenticada en la cuenta del proyecto, la publicación de la función se hace desde la raíz.

```sh
supabase functions deploy tectra --project-ref eurumntyaxnbmutmuyjf
```

El [punto de entrada](supabase/functions/tectra/index.ts) importa los tres JSON públicos. Para usar el editor del panel, empaquetar primero con el siguiente comando y pegar el resultado en `index.ts`.

```sh
mkdir -p .tmp
npx --no-install esbuild supabase/functions/tectra/index.ts --bundle --platform=neutral '--external:node:*' --format=esm --target=es2022 --charset=utf8 --outfile=.tmp/tectra.js
```

Mantener activado `verify_jwt` en [config.toml](supabase/config.toml) y en el panel de la función. Configurar `SUPABASE_ANON_KEY` en el entorno de producción de Vercel con el JWT público `anon` del proyecto y volver a desplegar el sitio. El middleware solo lo envía en la cabecera de las rutas de la bandeja. La función comprueba por separado la sesión de cada funcionario mediante la cookie. Las claves de servicio proceden exclusivamente del entorno de Supabase. Nunca deben estar en Vite, Git ni Vercel.

Para dar acceso, crear el usuario en Authentication y registrar su UUID confirmado en `public.tectra_members`, con una sola entidad entre `infi`, `municipio` o `dtsc`. Eliminar la membresía revoca el acceso. No dar privilegios de administración de Supabase al usuario de la bandeja.

## Comprobaciones

- `npm test` ejecuta pruebas de la lógica compartida y de la función con Auth, Storage y PostgREST simulados.
- [server/bandeja.test.sql](server/bandeja.test.sql) se ejecuta en PostgreSQL temporal vacío, nunca en el proyecto alojado. Crea sustitutos de los objetos de plataforma dentro de una transacción y revierte la prueba.
- En la web, comprobar que `/api/session` sin cookie devuelve un usuario nulo y que `/api/cases` devuelve 401. Iniciar sesión, contrastar un extracto público y verificar que al salir se pierde el acceso a expedientes y originales.
- Al actualizar el corte de SECOP II, volver a desplegar la función y el sitio con los mismos archivos. El piloto todavía requiere revisión humana de los campos extraídos y de las alertas.
