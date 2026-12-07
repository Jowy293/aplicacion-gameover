# 🔄 Guía de sincronización automática en Windows (Game Over FC)

Esta guía explica cómo poner en marcha la sincronización automática con **ligacomarcal.com** en cualquier ordenador con Windows en **5 minutos** (ideal si cambias de PC o se te estropea el actual).

> **¿Por qué se ejecuta desde un PC y no desde GitHub Actions?**  
> `ligacomarcal.com` está detrás de Cloudflare y bloquea las IPs de servidores de centros de datos (como GitHub Actions), pero funciona con normalidad (`200 OK`) desde cualquier conexión doméstica en España.

---

## 1. Requisitos (solo una vez en un PC nuevo)

1. **Instalar Node.js (versión LTS):** descárgalo gratis desde https://nodejs.org/ e instálalo dando a *Siguiente* en todo.
2. **Descargar el repositorio del proyecto:**
   - Con **GitHub Desktop**: clona `https://github.com/Jowy293/aplicacion-gameover`.
   - O descargando el código en una carpeta fija (por ejemplo `C:\Users\TuUsuario\Documents\GitHub\aplicacion-gameover`).

---

## 2. Conseguir el archivo `service-account.json` de Firebase

Este archivo es la "llave" para que tu PC pueda guardar la clasificación, el calendario y enviar las notificaciones en Firebase. **Nunca se sube a GitHub** (ya está protegido en `.gitignore`).

Si no tienes una copia guardada (en un pendrive, Drive privado, etc.), puedes descargarlo de nuevo en 1 minuto:

1. Entra en https://console.firebase.google.com/ y abre el proyecto de **Game Over FC**.
2. Pulsa el icono de rueda dentada ⚙️ (arriba a la izquierda) → **Configuración del proyecto**.
3. Ve a la pestaña **Cuentas de servicio**.
4. Pulsa el botón **Generar nueva clave privada** → **Generar clave**.
5. Se descargará un archivo `.json`. **Renómbralo a exactamente `service-account.json`** y cópialo dentro de la carpeta `scripts/` del proyecto:
   ```text
   aplicacion-gameover\scripts\service-account.json
   ```

---

## 3. Activar la sincronización automática (1 doble clic)

Entra en la carpeta `scripts/` y haz doble clic en:

- **`instalar_sync_windows.bat`**

Este archivo hace todo automáticamente:
1. Instala la librería `firebase-admin` (solo la primera vez).
2. Crea la tarea programada **`GameOverFC_SyncLiga`** en Windows para que se ejecute **cada 30 minutos en segundo plano** (sin abrir ventanas negras molestas).
3. Lanza una primera sincronización al momento para que compruebes que todo funciona.

---

## 4. Uso diario y mantenimiento

Dentro de la carpeta `scripts/` tienes estos accesos directos:

| Archivo | Para qué sirve |
| :--- | :--- |
| **`sincronizar_ahora.bat`** | Fuerza una sincronización al instante viendo el resultado en pantalla (por ejemplo, si sabes que acaban de subir un horario o un resultado). |
| **`instalar_sync_windows.bat`** | Instala o repara la tarea automática en este ordenador (útil si cambias de PC o mueves la carpeta del proyecto). |
| **`desinstalar_sync_windows.bat`** | Quita la tarea automática del Programador de Tareas de Windows. |
| **`sync.log`** | Archivo de texto donde se guarda el registro de cada sincronización automática (ábrelo con el Bloc de notas para comprobar que está funcionando). |

---

## 5. Qué hace exactamente cada 30 minutos

1. Lee la **clasificación** en `ligacomarcal.com` y la actualiza en la app.
2. Lee las **13 jornadas completas** de la liga (horarios, pistas, resultados y quién descansa) para la pestaña **Partidos → 📅 Toda la liga**.
3. Actualiza los **partidos de Game Over FC** sin borrar nunca los votos ni el Fantasy.
4. Si la federación acaba de **publicar o cambiar la hora de un partido**, abre automáticamente la votación de asistencia y envía una **notificación push** a todos los móviles:
   > *"⚽ ¡Hora del partido publicada! Vuestro partido contra [Rival] (...) es el [día y hora] en [pista]. ¡Empezad a apuntaros a la lista antes del [cierre]!"*

---

## 6. Si cambias de ordenador en el futuro

1. En el PC viejo (si aún funciona), ejecuta `desinstalar_sync_windows.bat` (opcional).
2. En el PC nuevo, repite los pasos **1, 2 y 3** de esta guía. En menos de 5 minutos volverá a estar todo funcionando igual.
