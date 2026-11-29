<div align="center">

# 🔎 TextTrace

**Detecta si un texto fue escrito con inteligencia artificial.**

Pega un texto o sube un documento y recibe un porcentaje de probabilidad de IA, las frases marcadas una por una y un informe en PDF firmado.

![Laravel](https://img.shields.io/badge/Laravel-13-FF2D20?logo=laravel&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Inertia](https://img.shields.io/badge/Inertia-3-9553E9?logo=inertia&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-06B6D4?logo=tailwindcss&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-009688?logo=fastapi&logoColor=white)
![PHP](https://img.shields.io/badge/PHP-8.3-777BB4?logo=php&logoColor=white)

</div>

---

## ✨ Qué hace

| | |
|---|---|
| 📝 **Muchas entradas** | Texto pegado, **DOCX**, **PPTX**, **PDF** e **imágenes** con texto. |
| 🎯 **Resultado claro** | Porcentaje global de IA, nivel de confianza y qué tanto coinciden los detectores. |
| 🖍️ **Frase por frase** | Cada oración se resalta según su probabilidad de haber sido generada. |
| 🧠 **Evaluación en palabras** | Una lectura del resultado explicada en lenguaje natural, con indicios de plagio. |
| 📄 **Informe en PDF** | Descargable, con folio y firma que se puede verificar después. |
| 🔒 **Topes de consumo** | Cada proveedor tiene un presupuesto; al agotarlo deja de consultarse. |

La extracción de texto de documentos ocurre en el navegador (`pdfjs-dist`, `fflate`, `tesseract.js`); las imágenes difíciles se transcriben en el servicio.

## 🏗️ Arquitectura

```mermaid
flowchart LR
    U[👤 Navegador<br/>React + Inertia] -->|páginas| L[Laravel 13]
    U -->|análisis| P[Servicio Python<br/>FastAPI :8766]
    P --> D[Detectores de IA]
    P --> G[Gemini · Vertex AI<br/>transcripción y evaluación]
    P --> R[Informes PDF firmados]
```

- **Laravel** sirve la aplicación, las páginas y las cuentas de usuario (Fortify).
- **El servicio Python** (`python-service/`) consulta los detectores, combina sus resultados, transcribe imágenes y genera los informes.

## 🧰 Requisitos

- PHP 8.3 y Composer
- Node.js y [pnpm](https://pnpm.io)
- Python 3.11 o superior
- MySQL (en desarrollo se usa [Laragon](https://laragon.org))

## 🚀 Puesta en marcha

```bash
# 1. Dependencias de PHP y de JavaScript
composer install
pnpm install

# 2. Configuración de Laravel
cp .env.example .env
php artisan key:generate
php artisan migrate

# 3. Configuración del servicio Python
cp python-service/.env.example python-service/.env
```

Llena las claves de `python-service/.env` (ver abajo) y arranca todo a la vez:

```bash
composer run dev
```

Esto levanta el servidor de Laravel, la cola, Vite y el servicio Python. La primera vez, `python-service/iniciar.cmd` crea el entorno virtual e instala `requirements.txt`.

> 💡 Para desarrollar sin gastar saldo, pon `TEXTTRACE_MOCK=1` en `python-service/.env`: el servicio responde con resultados simulados.

## ⚙️ Configuración

### Laravel (`.env`)

| Variable | Para qué sirve |
|---|---|
| `APP_URL` | URL de la app, por ejemplo `http://texttrace.test`. |
| `DB_*` | Conexión a MySQL (base `texttrace`). |
| `VITE_FASTAPI_URL` | Dirección del servicio Python, por defecto `http://127.0.0.1:8766`. |

### Servicio Python (`python-service/.env`)

| Variable | Para qué sirve |
|---|---|
| `TEXTTRACE_MOCK` | `1` para respuestas simuladas. |
| `GPTZERO_API_KEY`, `PANGRAM_API_KEY` | Claves de los detectores. |
| `*_BUDGET_*` | Topes de consumo por proveedor. |
| `GOOGLE_APPLICATION_CREDENTIALS` | Credenciales de Vertex AI para Gemini. |
| `GEMINI_MODEL`, `ASSESSMENT_MODEL`, `GEMINI_FALLBACK_MODEL` | Modelos de transcripción, evaluación y respaldo. |
| `REPORT_SIGNING_KEY` | Clave para firmar los PDF; si falta, se genera al iniciar. |

Los archivos `.env` nunca se suben al repositorio.

## 🧪 Calidad de código

```bash
composer test          # Pint + pruebas con Pest
pnpm run lint          # ESLint
pnpm run format        # Prettier
pnpm run types:check   # TypeScript
```

## 📁 Estructura

```
texttrace/
├── app/                  # Laravel: controladores, modelos, Fortify
├── resources/js/
│   ├── pages/            # home, analyze, dashboard, auth, settings
│   └── lib/texttrace/    # análisis, extracción de documentos, informes
├── python-service/       # FastAPI: detectores, evaluación, PDF
├── routes/               # Rutas web
└── tests/                # Pruebas con Pest
```

## ⚠️ Aviso

Los resultados son una **estimación**, no una prueba de autoría. Úsalos como un indicio más y no como única base para decisiones importantes.
