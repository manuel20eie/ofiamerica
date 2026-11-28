# OfiAmérica · Gestión de clientes

Aplicación web instalable (PWA) para registrar y seguir a los clientes de OfiAmérica:
casos A/B/C/D con sus etapas, bitácora, contratos y renovaciones, Petición Administrativa al SII,
cambio de dirección, facturación, reporte mensual y exportación a Excel. Modo claro/oscuro.

- Interfaz: HTML + JavaScript (Vite), estilo "Cercano" (Plus Jakarta Sans, Material Symbols Rounded).
- Datos e inicio de sesión: Supabase (Postgres con reglas RLS; solo correos autorizados).
- Se instala en iPhone (Safari > Compartir > Agregar a pantalla de inicio) y en Windows (Edge/Chrome > Instalar).
- Cada publicación se descarga sola en los equipos al abrir la app.

## Configuración (una vez)
1. En Supabase: SQL Editor > pegar `supabase/schema.sql` (cambiando `TU_CORREO@ejemplo.com`) > Run.
2. Authentication > Users > Add user (mismo correo, con contraseña, "Auto confirm").
3. Authentication > Sign In / Providers: desactivar "Allow new users to sign up".
4. Authentication > URL Configuration: Site URL = dirección pública de la app.
5. Poner la Project URL y la clave anon en `src/config.js`.

## Desarrollo
```
npm install
npm run dev     # sin config de Supabase corre en "modo local" (datos solo en el navegador)
npm run build
```
No se guardan claves de clientes en el sistema.
