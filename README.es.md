<div align="center">

# Skill Advisor

**Diga qué está construyendo: recibe skills ordenadas para su proyecto y verificadas antes de instalarse.**

![Versión 1.5.0](https://img.shields.io/badge/version-1.5.0-2563eb)
![Licencia: MIT](https://img.shields.io/badge/license-MIT-2563eb)
![Node.js 22.20+](https://img.shields.io/badge/node-22.20%2B-16a34a)

[English](README.md) · [Français](README.fr.md) · **Español** · [العربية](README.ar.md)

[Descargar para Mac](https://github.com/warezfr/skill-advisor/releases/latest) · [Manual](docs/install/INSTALL.es.md) · [Novedades (en inglés)](CHANGELOG.md)

![La pantalla Recommendations (Recomendaciones) para una landing page: skills ordenadas con una puntuación sobre 100, el motivo de cada elección y un aviso en una de ellas](docs/assets/screenshots/04-recommandations.png)

</div>

- **Un consejo que parte de su proyecto** — elija un objetivo, responda a unas preguntas y reciba una lista ordenada con el motivo de cada skill.
- **Una verificación antes de instalar nada** — cada skill se descarga en una carpeta temporal y se analiza con 13 reglas. Un patrón de alto riesgo la deja en espera.
- **Un solo lugar para todos sus agentes** — skills, servidores MCP y plugins para Claude Code, Cursor, Codex, Gemini CLI y otros, con actualizaciones y copias de seguridad.

En macOS o Linux ([Windows está más abajo](#instalar-con-un-script)):

```bash
curl -fsSLO https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.sh
bash install.sh
```

La aplicación se abre en su navegador. Haga clic en **Advice** (Consejo) y elija un objetivo.

**Necesita** [Node.js](https://nodejs.org) 22.20 o posterior, con npm, y al menos un agente de programación, como Claude Code o Cursor: sin agente, puede leer el consejo pero no instalar una skill. La aplicación para Mac requiere además un chip de Apple y macOS 14 o posterior. No está notarizada por Apple: macOS la bloquea la primera vez, y [usted la autoriza una vez](#la-aplicación-para-mac).

*Skill Advisor es un proyecto independiente. No está afiliado a Anthropic, Cursor, OpenAI, Google, skills.sh ni ClawHub. Busca patrones de riesgo conocidos; no demuestra que una skill sea segura.*

---

## Por qué Skill Advisor

Una Agent Skill es una carpeta con un archivo `SKILL.md` que enseña a un agente de IA a hacer bien una tarea concreta. Hay muchas más de las que se pueden comparar a mano, y una búsqueda por palabra clave solo ayuda cuando ya se sabe qué buscar.

Skill Advisor empieza un paso antes: por lo que usted está construyendo.

- **Da sus motivos.** Cada tarjeta dice por qué la skill encaja con sus respuestas. Las skills de otra tecnología o de otro tema van a una lista aparte, "Other options" (Otras opciones).
- **Muestra su puntuación.** La popularidad cuenta 40 puntos, la reputación de la fuente 25, la actualidad 15 y la seguridad 20. La puntuación se calcula; no se basa en opiniones de usuarios.
- **Muestra los avisos.** Una skill con un aviso sigue en la lista, con el aviso a la vista. Usted decide.

Quizá no la necesite. Si ya sabe qué skill quiere, `npx skills add` la instala con un solo comando. Además, el consejo solo abarca las skills puntuadas, una pequeña parte de lo que la búsqueda puede encontrar: vea [El catálogo](#el-catálogo).

Skill Advisor funciona en su máquina, en su navegador o como aplicación para Mac. La interfaz está en inglés y en francés. Sigue el idioma de su navegador o de su Mac: en francés si está en francés, en inglés en los demás casos. Para cambiarlo, use el botón EN / FR al final del menú, o los ajustes de la aplicación para Mac. Esta guía da el nombre en inglés de cada pantalla y su significado en español.

## Instalación

### Instalar con un script

Un script descarga Skill Advisor, instala sus dependencias, lo comprueba e inicia la aplicación en su navegador. Le pregunta el idioma, francés o inglés. No instala ningún software del sistema ni pide permisos de administrador. Necesita [Node.js](https://nodejs.org) 22.20 o posterior, con npm.

macOS y Linux:

```bash
curl -fsSLO https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.sh
bash install.sh
```

Windows, en PowerShell:

```powershell
irm https://raw.githubusercontent.com/warezfr/skill-advisor/main/install.ps1 -OutFile install.ps1
powershell -ExecutionPolicy Bypass -File install.ps1
```

Lea un script antes de ejecutarlo. Sus opciones están en el [manual](docs/install/INSTALL.es.md).

![El script de instalación](docs/assets/screenshots/15-terminal-install-en.png)

*El script termina con la dirección de la aplicación. Aquí se ejecutó con `--no-open`, así que el navegador no se abrió.*

### Iniciar, detener, actualizar, desinstalar

| Acción | Qué hacer |
|---|---|
| Detener | Pulse Ctrl+C en el terminal donde se ejecuta la aplicación. |
| Volver a iniciar | Vaya a la carpeta de instalación (`~/skill-advisor`, o `skill-advisor` en su perfil de usuario en Windows) y ejecute `npm start`. En Windows, ejecute `npm.cmd start`. |
| Actualizar | Vuelva a ejecutar el script de instalación. Una copia instalada con git se actualiza. Una copia instalada sin git se conserva tal cual, y el script lo dice: borre antes su carpeta y después ejecute el script, o instale en otra carpeta con `--dir`. |
| Desinstalar | Active sus skills desactivadas y exporte las copias de seguridad que quiera conservar. Después borre la carpeta de instalación y la carpeta `~/.skill-advisor`. |

En Windows, use `npm.cmd start`, como indica el script de instalación: la directiva de ejecución por defecto de PowerShell puede rechazar `npm start`, porque bloquea `npm.ps1`.

Las skills que instaló siguen en sus agentes después de desinstalar Skill Advisor. Desinstálelas antes en la aplicación si ya no las quiere.

### Opciones

Póngalas después de `npm start --`, por ejemplo `npm start -- --port 4317`.

| Opción | Efecto |
|---|---|
| `--port <n>` | Escuchar en este puerto. Sin ella, el sistema elige un puerto libre. |
| `--no-open` | No abrir el navegador. La dirección se muestra igualmente. |
| `--project <carpeta>` | Usar esta carpeta como carpeta del proyecto. |
| `--home <carpeta>` | Solo para pruebas: usar esta carpeta como carpeta personal. |
| `--version` | Mostrar la versión y detenerse. |
| `--help` | Mostrar la ayuda, en inglés o en francés, y detenerse. `SA_LANG=en` o `SA_LANG=fr` elige el idioma de los mensajes del terminal. |

### A mano

```bash
git clone https://github.com/warezfr/skill-advisor.git
cd skill-advisor
npm ci --omit=dev
npm start
```

**El manual paso a paso: [docs/install/INSTALL.es.md](docs/install/INSTALL.es.md).**

## La aplicación para Mac

El mismo motor y las mismas pantallas, en una ventana nativa.

[**Descargar la última versión**](https://github.com/warezfr/skill-advisor/releases/latest) (`.dmg` o `.zip`). Necesita un Mac con chip de Apple, macOS 14 o posterior y [Node.js](https://nodejs.org) 22.20 o posterior.

> [!IMPORTANT]
> La aplicación no está notarizada por Apple, así que macOS la bloquea la primera vez. Ábrala una vez, vaya a Ajustes del Sistema, Privacidad y seguridad, y elija "Abrir igualmente". Si lo prefiere, constrúyala desde el código fuente: vea [mac/README.md](mac/README.md) (en francés).

Después, la aplicación le avisa de cada versión nueva. Se actualiza sola cuando usted lo confirma: descarga el archivo, comprueba su huella, se cierra y se vuelve a abrir. Hasta la 1.4.0, todavía hay que reemplazar la aplicación a mano.

En el primer inicio, un asistente de seis pasos mira sus herramientas, sus carpetas y sus agentes. No instala nada, y solo lee una carpeta protegida por macOS después de su clic.

| Primer inicio | Mi máquina |
|---|---|
| ![Primer inicio](docs/assets/screenshots/mac-bienvenue.png) | ![Mi máquina](docs/assets/screenshots/mac-machine.png) |

| Consejo | Mis skills |
|---|---|
| ![Consejo](docs/assets/screenshots/mac-conseil.png) | ![Mis skills](docs/assets/screenshots/mac-skills.png) |

| Novedades de la base | Tema oscuro |
|---|---|
| ![Novedades de la base](docs/assets/screenshots/mac-nouveautes.png) | ![Tema oscuro](docs/assets/screenshots/mac-sombre.png) |

## Recorrido por la aplicación

Todas las capturas muestran la aplicación real en una máquina de prueba con cuatro agentes: Claude Code, Cursor, Codex y Gemini CLI.

### 1. Mi máquina

"My machine" (Mi máquina) cuenta sus skills y agentes, las actualizaciones, las skills que revisar y el contexto que cuestan. La lista de abajo indica qué requiere primero su atención. Cada punto propone acciones, como desactivar, desinstalar, reparar un enlace o conservar su versión. Cuando se publica una versión más reciente de Skill Advisor, un aviso lo indica y muestra los pasos para actualizar. Nada se instala sin usted.

![Mi máquina](docs/assets/screenshots/01-ma-machine.png)

### 2. Consejo: un objetivo y unas preguntas

"Advice" (Consejo) ofrece 17 objetivos: un sitio web, una aplicación, análisis de datos, un backend, pruebas, seguridad, documentos y más. Después hace unas preguntas cortas sobre su proyecto. El panel de la derecha guarda sus respuestas. También puede buscar entre 112 escenarios, como una landing page o una aplicación para macOS.

| Objetivo | Preguntas |
|---|---|
| ![Objetivo](docs/assets/screenshots/02-objectif.png) | ![Preguntas](docs/assets/screenshots/03-questions.png) |

### 3. Recomendaciones ordenadas

Primero vienen las skills hechas para su proyecto, ordenadas por sus respuestas y después por puntuación. Las demás siguen en "Other options" (Otras opciones), cada una con el motivo: otra tecnología, otro tema, o una copia de una skill ya propuesta. Cada tarjeta dice por qué encaja y muestra sus avisos. Las mejores de la primera lista aparecen marcadas; en "Other options" no hay nada marcado. "See details" (Ver el detalle) explica la puntuación: popularidad 40, reputación de la fuente 25, actualidad 15, seguridad 20.

![Recomendaciones](docs/assets/screenshots/04-recommandations.png)

### 4. Verificar antes de escribir

"Check before writing" (Verifique antes de escribir) enumera lo que se creará, en qué carpetas, para todos los proyectos o para un solo proyecto. Cuando usted confirma, Skill Advisor descarga cada skill en una carpeta temporal y ejecuta primero la verificación de seguridad.

- **Skill retenida.** Una skill con un patrón de riesgo alto queda retenida: no se escribe nada para ella hasta que usted elige "Install despite the warning" (Instalar pese al aviso).
- **Conflicto.** Cuando ya hay una skill con el mismo nombre, copiada a mano o de otra fuente, no se escribe nada. Usted elige conservarla o reemplazarla: Skill Advisor hace antes una copia de seguridad.
- **Carpeta compartida.** "Shared folder" (Carpeta compartida) es `~/.agents/skills`. Varios agentes la leen, por ejemplo Cursor, Gemini CLI y Codex. La pantalla nombra los lectores encontrados en su máquina. Una skill colocada ahí les llega a todos, y cada otro agente elegido recibe un enlace a ella. Sin la carpeta compartida, cada agente elegido recibe su propia copia.

![Verificar antes de escribir](docs/assets/screenshots/05-installation.png)

### 5. Mis skills

"My skills" (Mis skills) enumera cada skill con sus agentes, su estado, el resultado de su verificación y su coste en contexto. El panel de detalle muestra la puntuación y los avisos.

- **Actualizar.** "Check for updates" (Buscar actualizaciones) consulta la fuente de cada skill. Para una skill con actualización, "What changes" (Qué cambia) enumera los archivos añadidos, quitados y modificados, y la verificación de la nueva versión. Una actualización con un patrón de riesgo alto queda retenida hasta que usted la fuerce. Después de una actualización, los mismos agentes ven la skill: ningún agente la gana.
- **Desactivar y activar.** El interruptor mueve la skill a `~/.skill-advisor/disabled` y la devuelve. El agente deja de cargarla.
- **Desinstalar.** La confirmación ofrece "Keep a backup" (Guardar una copia de seguridad), marcada por defecto.

![Mis skills con el panel de detalle](docs/assets/screenshots/06-mes-skills.png)

### 6. Copias de seguridad

"Backups" (Copias de seguridad) guarda copias de skills tal como estaban, con sus agentes y el resultado de su verificación, en `~/.skill-advisor/backups`.

- **Bajo demanda.** Marque skills en "My skills" y elija "Back up" (Guardar copia). Añada un nombre de 80 caracteres y una nota de 500 caracteres como máximo.
- **Restaurar.** Cada copia vuelve a su sitio. Cuando ya hay algo en ese sitio, no se escribe nada.
- **Exportar e importar.** Exporte una copia de seguridad como un solo archivo `.tar.gz`. En otra máquina, impórtelo: cada skill se verifica de nuevo y se guarda como una nueva copia. Todavía no se instala nada.
- **Aplicar a otros agentes.** Copie las skills de una copia de seguridad a cualquier agente conocido o a un agente añadido a mano. Una skill que ya está con el mismo contenido se omite. Para una versión distinta usted elige "Skip" (Omitir) o "Replace" (Reemplazar): Reemplazar hace antes una copia de la versión presente.

| Copias de seguridad | Aplicar a otros agentes |
|---|---|
| ![Copias de seguridad](docs/assets/screenshots/07-sauvegardes.png) | ![Aplicar a otros agentes](docs/assets/screenshots/08-appliquer.png) |

### 7. Agentes

Skill Advisor conoce 78 agentes y encuentra los que están instalados en su máquina. Elija cuáles reciben las instalaciones, añada un agente a mano con su carpeta de skills, oculte un agente, o vacíe un agente de todas sus skills, con una copia de seguridad opcional. La carpeta compartida ocupa una línea, con sus lectores debajo.

![Agentes](docs/assets/screenshots/09-agents.png)

### 8. Servidores MCP y plugins

"MCP servers" (Servidores MCP) lee los servidores en la configuración de sus agentes. Puede modificarlos, desactivarlos, copiarlos o quitarlos. Los valores reconocidos como secretos se ocultan en la pantalla. "Plugins" muestra lo que aporta cada plugin y los hooks que ejecutan comandos por sí solos. Cada pantalla tiene también un catálogo puntuado.

| Servidores MCP | Plugins |
|---|---|
| ![Servidores MCP](docs/assets/screenshots/12-mcp.png) | ![Plugins](docs/assets/screenshots/13-plugins.png) |

### 9. Búsqueda, en claro u oscuro

"Search" (Búsqueda) busca entre más de 36 000 skills con la base del día, o 1674 con la copia incluida con la aplicación, con filtros por tipo de proyecto, instalaciones y avisos. La pantalla muestra la fecha y la fuente de la base: "Database of 2026-12-24 · bundled copy" indica la copia incluida con la aplicación, que se usa cuando no se puede leer la base del día. El botón con forma de luna cambia al tema oscuro.

| Búsqueda | Tema oscuro |
|---|---|
| ![Búsqueda](docs/assets/screenshots/10-recherche.png) | ![Tema oscuro](docs/assets/screenshots/11-theme-sombre.png) |

## La carpeta del proyecto

Por defecto, Skill Advisor instala para todos sus proyectos. Para instalar solo para un proyecto, indique su carpeta: inicie con `npm start -- --project <carpeta>`, o escríbala en el campo "Project folder" (Carpeta del proyecto) de la pantalla de instalación o de la pantalla de agentes. Las skills de ese proyecto aparecen entonces en "My skills". Gestiónelas desde la carpeta del proyecto: las acciones de la aplicación solo cambian skills instaladas para todos los proyectos.

## Seguridad y privacidad

- La aplicación escucha solo en `127.0.0.1`. Otras máquinas no pueden alcanzarla.
- En cada inicio muestra una dirección de un solo uso. La dirección funciona una vez, en los 10 minutos siguientes. La pestaña que la abrió conserva la sesión, y recargar esa pestaña sigue funcionando. Otra pestaña muestra "Session expired" (Sesión caducada): detenga la aplicación con Ctrl+C y vuelva a ejecutar `npm start`. No comparta esa dirección.
- Sin cookies de seguimiento: una cookie en su equipo guarda su idioma, otra su tema, y nada más. Su configuración queda en `~/.skill-advisor`, legible solo por usted en macOS y Linux.
- No se envía nada sobre usted a ningún sitio. La aplicación solo se conecta a internet para descargar las skills que usted instala y buscar sus actualizaciones, desde su fuente (GitHub para casi todas las skills), para leer la base pública del día en GitHub, como máximo una vez cada 20 horas, y para pedir a GitHub el número de la última versión de Skill Advisor, como máximo una vez por hora. Otras dos cosas ocurren solo cuando usted hace clic: «Search elsewhere» envía las palabras de su búsqueda a SkillsMP y a Skills Directory, y «Update» descarga la nueva aplicación para Mac desde GitHub. La página carga sus fuentes desde Google Fonts. La telemetría de la herramienta `skills` está desactivada.

## La verificación de seguridad

La aplicación ejecuta la verificación por usted. También puede ejecutarla sobre cualquier carpeta que contenga una subcarpeta por skill. Lee los archivos como texto y nunca los ejecuta.

```bash
node tools/skill-scan.mjs examples/skills
```

![Resultado de la verificación](docs/assets/screenshots/14-terminal-scan.png)

| Veredicto | En la interfaz | Significado |
|---|---|---|
| `vert` (verde) | No known pattern (Ningún patrón conocido) | No se encontró ningún patrón conocido. |
| `vert-remarques` (verde con notas) | Remarks (Notas) | Solo hallazgos de gravedad baja. |
| `orange` (naranja) | To look at (Para revisar) | Al menos un hallazgo de gravedad media. |
| `rouge` (rojo) | Risk pattern (Patrón de riesgo) | Un hallazgo grave, o archivos de credenciales junto con un envío de datos al exterior. |

Las 13 reglas buscan: comandos que descargan y ejecutan, código oculto, marcas de un programa malicioso conocido, un programa que se debe ejecutar en cuanto se instala la skill, inyección de instrucciones, texto invisible, archivos de credenciales, envío de datos al exterior, comandos privilegiados o destructivos, direcciones sospechosas, scripts que llaman a la red, peticiones de instalar programas, y archivos `.env` o claves de API.

> [!WARNING]
> Un veredicto verde significa "ningún patrón conocido encontrado". No significa "segura". Lea una skill antes de confiar en ella.

## El catálogo

- 601 skills puntuadas, en 16 tipos de proyecto, alimentan el consejo en la copia incluida con la aplicación, y algunas más con la base del día. Cada una tiene una puntuación, un número de instalaciones, las estrellas de su repositorio y sus avisos. Un aviso nunca quita una skill de la lista: se muestra, y usted decide.
- La copia incluida con la aplicación contiene 1674 skills: las más instaladas de skills.sh, más las elegidas para los escenarios. La base del día contiene unas 4000.
- Con la base del día, la búsqueda cubre además más de 32 000 skills leídas en su repositorio de GitHub, a partir del mapa del sitio público de skills.sh, de los temas y listas de GitHub, y de ClawHub. Con el tiempo se añaden más. No cubre todo skills.sh. Se eliminan las copias y se descarta toda skill con un patrón de riesgo. Estas skills no tienen nota, así que el consejo no las propone.
- La aplicación incluye una copia del 24 de diciembre de 2026. Con conexión, lee la última base publicada de skills, plugins y servidores MCP, llamada "base del día". La pantalla muestra su fecha.
- Léalo aquí: [catalog/CATALOGUE.md](catalog/CATALOGUE.md) (en francés). Datos en bruto: [catalog/catalog.json](catalog/catalog.json).

## Sistemas probados

**La versión 1.5.0 solo se probó en macOS.** Las comprobaciones automáticas de GitHub no pudieron ejecutarse para esta versión. La última que las superó todas, en los tres sistemas, es la 1.4.0.

Lo que cubren las comprobaciones automáticas cuando se ejecutan:

| Sistema | Node.js | Qué se ejecuta |
|---|---|---|
| macOS | 22.20.0 y 26 | Todas las pruebas sin red, pruebas de extremo a extremo en Chrome sin ventana |
| Ubuntu | 22.20.0 y 26 | Todas las pruebas sin red, pruebas de extremo a extremo en Chrome sin ventana, comprobaciones de `install.sh` |
| Windows | 22.20.0 y 26 | Todas las pruebas sin red, pruebas de extremo a extremo en Chrome sin ventana, análisis de `install.ps1` con Windows PowerShell 5.1 |

## Estructura del proyecto

```text
app/           La aplicación local: servidor en 127.0.0.1 y acciones sobre sus skills
prototype/     La interfaz (HTML, CSS, JavaScript, sin framework)
catalog/       Catálogo, instantánea de datos y los scripts que lo construyen
tools/         skill-scan.mjs, la verificación de seguridad estática
examples/      Dos skills de ejemplo para la verificación: una segura, otra escrita para fallar
test/          Pruebas de extremo a extremo y el lanzador de pruebas
mac/           La aplicación para Mac (SwiftUI)
docs/          Manual de instalación, capturas e informes de estudio
install.sh     Script de instalación para macOS y Linux
install.ps1    Script de instalación para Windows
```

## Informar de un problema

- Errores y preguntas: [issues de GitHub](https://github.com/warezfr/skill-advisor/issues).
- Problemas de seguridad: no abra un issue público. Abra un [aviso de seguridad privado](https://github.com/warezfr/skill-advisor/security/advisories/new) en GitHub.

Consulte [CHANGELOG.md](CHANGELOG.md) (en inglés) para los cambios de cada versión.

## Licencia

Skill Advisor tiene licencia [MIT](LICENSE). Usa seis paquetes, instalados por npm:

- [`skills`](https://www.npmjs.com/package/skills): MIT.
- [`tar`](https://www.npmjs.com/package/tar): BlueOak-1.0.0.
- [`add-mcp`](https://www.npmjs.com/package/add-mcp): Apache-2.0.
- [`jsonc-parser`](https://www.npmjs.com/package/jsonc-parser): MIT.
- [`yaml`](https://www.npmjs.com/package/yaml): ISC.
- [`@iarna/toml`](https://www.npmjs.com/package/@iarna/toml): ISC.

Sus propias dependencias conservan sus licencias (BlueOak-1.0.0, MIT, ISC). El contenido de cada skill pertenece a sus autores y conserva su propia licencia.

## Enlaces

- Artículo: [Skill Advisor 1.3.0](https://span.observer/es/skill-advisor-1-3-0-novedades/)
- Vídeo: [la primera versión en 20 segundos](https://www.youtube.com/watch?v=hjwuJ8zlqQc) (interfaz en francés)
- Índice de skills: [skills.sh](https://skills.sh)
