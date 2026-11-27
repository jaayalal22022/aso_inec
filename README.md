# Obsequios de Navidad INEC

Proyecto para Visual Studio Code, Vercel y Supabase. El catálogo conserva las 31 opciones. Cada socio tiene un obsequio y puede reemplazar la elección desde el carrito.

## 1. Preparar el padrón en tu computadora

Abre esta carpeta en Visual Studio Code. Instala Python y Node.js si aún no los tienes. En PowerShell, ejecuta:

```powershell
py -m pip install openpyxl
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Guarda el valor generado en tu gestor de contraseñas. Es tu `ASO_SECRET`. Usa el mismo valor para preparar el padrón, configurar Vercel y exportar el reporte. Si ya cargaste el padrón con la versión anterior, conserva el `ASO_SECRET` de esa carga y pasa directamente al paso 3. Si tu comando de Python es `python`, úsalo en lugar de `py`.

Crea `ASO_privado` junto a la carpeta `Navidad_INEC` y guarda allí `socios.xlsx`. Por ejemplo:

```text
Documentos/
  Navidad/
    Navidad_INEC/
    ASO_privado/
      socios.xlsx
```

Desde la terminal de la carpeta `Navidad_INEC`, ejecuta:

```powershell
py scripts/padron.py revisar "..\ASO_privado\socios.xlsx"
py scripts/padron.py preparar "..\ASO_privado\socios.xlsx" --salida "..\ASO_privado\carga_2026"
```

El segundo comando solicita `ASO_SECRET` sin mostrarlo y genera `ASO_privado/carga_2026/cargar_padron.sql`. Ese archivo contiene identificadores derivados de las cédulas. Conserva el Excel y el SQL en la carpeta privada, fuera de los archivos de la página.

En el Excel revisado hay 144 filas y 143 socios únicos. Las filas 113 y 114 corresponden al mismo registro. El script cuenta a esa persona una vez y repone los ceros iniciales de las cédulas de nueve dígitos. Si se esperaban 144 personas distintas, revisa el padrón antes de compartir el enlace.

## 2. Configurar Supabase

1. Crea un proyecto de Supabase para la Asociación.
2. Abre **SQL Editor** y ejecuta primero `supabase/instalar.sql`.
3. En una consulta nueva, ejecuta el `cargar_padron.sql` generado en tu computadora. Repetir esta carga agrega socios nuevos y conserva las elecciones ya registradas.
4. En **Settings → API Keys**, copia la clave de la sección **Secret keys** que comienza por `sb_secret_`. Anota la URL HTTPS del proyecto.

Solo el backend usa la clave de Supabase. La base guarda un identificador derivado por socio y, cuando se confirma, el número del obsequio elegido. Los cambios actualizan la misma fila.

## 3. Publicar en Vercel

1. Sube esta carpeta a GitHub con `api/`, `public/`, `server/`, `scripts/`, `supabase/` y los archivos de configuración en la raíz. Mantén fuera del repositorio el Excel, el archivo SQL generado y las claves.
2. En Vercel, importa el repositorio. Usa **Other** como *Framework Preset*. Deja el comando de compilación vacío y el directorio de salida como `public`, según la configuración incluida.
3. Antes de desplegar, agrega estas variables en **Settings → Environment Variables** para **Production**:

   | Variable | Valor |
   | --- | --- |
   | `SUPABASE_URL` | URL del proyecto Supabase |
   | `SUPABASE_SECRET_KEY` | Clave de Supabase que empieza por `sb_secret_`. Márcala como sensible |
   | `ASO_SECRET` | El mismo secreto utilizado para preparar el padrón. Márcalo como sensible |

4. Despliega y prueba con una cuenta conocida. Confirma un obsequio, consulta el carrito desde otro dispositivo iniciando sesión y prueba cambiarlo. Si cambias variables en Vercel, crea un nuevo despliegue.

Cada socio ingresa su cédula una vez por sesión. La página comprueba que el número esté en el padrón. Quien conozca la cédula de otro socio puede entrar con ese número y registrar o cambiar su elección. Usa **Cerrar sesión** en el carrito al terminar en un equipo compartido.

La página muestra el catálogo antes de ingresar la cédula. Comparte el enlace por los canales de la Asociación.

## 4. Descargar el listado de elecciones

Desde la misma carpeta, ejecuta el comando cambiando las rutas y la URL por las de tu proyecto:

```powershell
py scripts/padron.py reporte "..\ASO_privado\socios.xlsx" --url "https://tu-proyecto.supabase.co" --salida "..\ASO_privado\elecciones.csv"
```

El script solicita `ASO_SECRET` y `SUPABASE_SECRET_KEY` mediante entrada oculta, consulta Supabase y cruza los resultados con el Excel en tu computadora. El CSV privado incluye socio, obsequio, estado y fecha de actualización. Usa un nombre nuevo para cada descarga.

Documentación de [funciones de Vercel](https://vercel.com/docs/functions), [variables de Vercel](https://vercel.com/docs/environment-variables) y [claves de Supabase](https://supabase.com/docs/guides/api/api-keys).
