# Quick Shortcuts (`quick-shortcuts@local`)

Extensión de **GNOME Shell 51** para abrir submenús del Centro de Control (Quick Settings) y alternar controles rápidos con atajos `Super + tecla` estilo Windows.

## Atajos por defecto

| Acción | Atajo | Tipo |
| --- | --- | --- |
| Salida de audio | `Super + V` | Submenú |
| Entrada de audio / Micrófono | `Super + I` | Submenú |
| Wi-Fi | `Super + W` | Submenú |
| Bluetooth | `Super + B` | Submenú |
| Modo de energía | `Super + P` | Submenú |
| No molestar | `Super + N` | Toggle + OSD |
| Modo oscuro | `Super + D` | Toggle + OSD |
| Luz nocturna | `Super + G` | Toggle + OSD |

> Si tenés habilitada la opción **Reemplazar atajos conflictivos de GNOME**, la extensión libera temporalmente combinaciones por defecto que chocan (`Super+V` de notificaciones, `Super+P` de cambiar pantalla, `Super+N` de enfocar notificación) y las restaura automáticamente al desactivarse.

## Características

- **Toggle inteligente en submenús**: presionar `Super+V` con el menú de salida de audio abierto lo cierra.
- **Totalmente personalizable**: activá/desactivá cada atajo o asigná cualquier otra combinación desde `prefs.js` (`gnome-extensions prefs quick-shortcuts@local`).
- **Compatible con `bottom-islands@local`**: funciona tanto con el panel superior de GNOME como con el dock inferior.

## Instalación

```bash
chmod +x install.sh
./install.sh
```

Luego cerrá sesión y volvé a entrar (en Wayland), o probala en una sesión anidada:

```bash
dbus-run-session -- gnome-shell --devkit --wayland
```

Activación:

```bash
gnome-extensions enable quick-shortcuts@local
```
