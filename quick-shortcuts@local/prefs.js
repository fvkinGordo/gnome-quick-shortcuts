import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const SUBMENU_ITEMS = [
    {
        id: 'open-audio-output',
        title: 'Salida de audio',
        subtitle: 'Abre el selector de auriculares, parlantes o HDMI',
        icon: 'audio-speakers-symbolic',
        defaultAccel: '<Super>v',
    },
    {
        id: 'open-audio-input',
        title: 'Entrada de audio / Micrófono',
        subtitle: 'Abre el selector de dispositivos de entrada',
        icon: 'audio-input-microphone-symbolic',
        defaultAccel: '<Super>i',
    },
    {
        id: 'open-wifi',
        title: 'Wi-Fi',
        subtitle: 'Abre la lista de redes inalámbricas',
        icon: 'network-wireless-symbolic',
        defaultAccel: '<Super>w',
    },
    {
        id: 'open-bluetooth',
        title: 'Bluetooth',
        subtitle: 'Abre la lista de dispositivos Bluetooth',
        icon: 'bluetooth-active-symbolic',
        defaultAccel: '<Super>b',
    },
    {
        id: 'open-power',
        title: 'Modo de energía',
        subtitle: 'Abre Rendimiento / Equilibrado / Ahorro',
        icon: 'power-profile-balanced-symbolic',
        defaultAccel: '<Super>p',
    },
];

const TOGGLE_ITEMS = [
    {
        id: 'toggle-dnd',
        title: 'No molestar',
        subtitle: 'Silencia o reactiva los banners de notificaciones',
        icon: 'notifications-disabled-symbolic',
        defaultAccel: '<Super>n',
    },
    {
        id: 'toggle-dark-mode',
        title: 'Modo oscuro',
        subtitle: 'Alterna entre estilo oscuro y claro del sistema',
        icon: 'weather-clear-night-symbolic',
        defaultAccel: '<Super>d',
    },
    {
        id: 'toggle-night-light',
        title: 'Luz nocturna',
        subtitle: 'Activa o desactiva el filtro de luz azul',
        icon: 'night-light-symbolic',
        defaultAccel: '<Super>g',
    },
];

function isValidAccel(mask, keyval) {
    return (
        Gtk.accelerator_valid(keyval, mask) ||
        (keyval === Gdk.KEY_Tab && mask !== 0)
    );
}

export default class QuickShortcutsPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.set_default_size(640, 680);

        const page = new Adw.PreferencesPage({
            title: 'Atajos',
            icon_name: 'preferences-desktop-keyboard-shortcuts-symbolic',
        });
        window.add(page);

        const generalGroup = new Adw.PreferencesGroup({
            title: 'Comportamiento',
        });
        page.add(generalGroup);

        const conflictsRow = new Adw.SwitchRow({
            title: 'Reemplazar atajos conflictivos de GNOME',
            subtitle: 'Libera temporalmente combinaciones como Super+V, Super+P o Super+N y las restaura al desactivar la extensión',
        });
        conflictsRow.set_active(settings.get_boolean('resolve-conflicts'));
        conflictsRow.connect('notify::active', () => {
            settings.set_boolean('resolve-conflicts', conflictsRow.get_active());
        });
        generalGroup.add(conflictsRow);

        const osdRow = new Adw.SwitchRow({
            title: 'Mostrar indicador en pantalla (OSD)',
            subtitle: 'Muestra confirmación visual al alternar No molestar, Modo oscuro o Luz nocturna',
        });
        osdRow.set_active(settings.get_boolean('show-osd'));
        osdRow.connect('notify::active', () => {
            settings.set_boolean('show-osd', osdRow.get_active());
        });
        generalGroup.add(osdRow);

        const submenusGroup = new Adw.PreferencesGroup({
            title: 'Submenús del Centro de Control',
            description: 'Presionar el mismo atajo con el submenú abierto lo cierra.',
        });
        page.add(submenusGroup);

        for (const item of SUBMENU_ITEMS)
            submenusGroup.add(this._createShortcutRow(window, settings, item));

        const togglesGroup = new Adw.PreferencesGroup({
            title: 'Toggles rápidos',
            description: 'Alternan la opción directamente sin abrir el Centro de Control.',
        });
        page.add(togglesGroup);

        for (const item of TOGGLE_ITEMS)
            togglesGroup.add(this._createShortcutRow(window, settings, item));
    }

    _createShortcutRow(window, settings, item) {
        const row = new Adw.ActionRow({
            title: item.title,
            subtitle: item.subtitle,
            icon_name: item.icon,
        });

        const shortcutLabel = new Gtk.ShortcutLabel({
            disabled_text: 'Sin asignar',
            valign: Gtk.Align.CENTER,
        });

        const updateLabel = () => {
            const accels = settings.get_strv(item.id);
            shortcutLabel.set_accelerator(accels[0] ?? '');
        };
        updateLabel();
        const changedId = settings.connect(`changed::${item.id}`, updateLabel);
        row.connect('destroy', () => settings.disconnect(changedId));

        const accelButton = new Gtk.Button({
            child: shortcutLabel,
            valign: Gtk.Align.CENTER,
            tooltip_text: 'Clic para cambiar el atajo',
            css_classes: ['flat'],
        });
        accelButton.connect('clicked', () => {
            this._openShortcutDialog(window, settings, item);
        });

        const resetButton = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            valign: Gtk.Align.CENTER,
            tooltip_text: `Restaurar (${item.defaultAccel})`,
            css_classes: ['flat'],
        });
        resetButton.connect('clicked', () => {
            settings.set_strv(item.id, [item.defaultAccel]);
        });

        const toggle = new Gtk.Switch({
            active: settings.get_boolean(`${item.id}-enabled`),
            valign: Gtk.Align.CENTER,
        });
        toggle.connect('notify::active', () => {
            settings.set_boolean(`${item.id}-enabled`, toggle.get_active());
        });

        row.add_suffix(accelButton);
        row.add_suffix(resetButton);
        row.add_suffix(toggle);
        row.set_activatable_widget(accelButton);

        return row;
    }

    _openShortcutDialog(parent, settings, item) {
        const dialog = new Adw.Window({
            title: `Atajo: ${item.title}`,
            transient_for: parent,
            modal: true,
            default_width: 400,
            default_height: 220,
            resizable: false,
        });

        const toolbarView = new Adw.ToolbarView();
        toolbarView.add_top_bar(new Adw.HeaderBar());

        const box = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            spacing: 12,
            margin_top: 24,
            margin_bottom: 24,
            margin_start: 24,
            margin_end: 24,
            valign: Gtk.Align.CENTER,
            halign: Gtk.Align.CENTER,
        });

        const titleLabel = new Gtk.Label({
            label: `Presioná la nueva combinación para\n<b>${item.title}</b>`,
            use_markup: true,
            justify: Gtk.Justification.CENTER,
        });

        const hintLabel = new Gtk.Label({
            label: 'Escape para cancelar · Backspace para quitar',
            css_classes: ['dim-label'],
        });

        box.append(titleLabel);
        box.append(hintLabel);
        toolbarView.set_content(box);
        dialog.set_content(toolbarView);

        const controller = new Gtk.EventControllerKey();
        controller.connect('key-pressed', (_ctrl, keyval, _keycode, state) => {
            const mask = state & Gtk.accelerator_get_default_mod_mask();

            if (mask === 0 && keyval === Gdk.KEY_Escape) {
                dialog.close();
                return Gdk.EVENT_STOP;
            }

            if (mask === 0 && keyval === Gdk.KEY_BackSpace) {
                settings.set_strv(item.id, []);
                dialog.close();
                return Gdk.EVENT_STOP;
            }

            if (keyval === Gdk.KEY_Super_L || keyval === Gdk.KEY_Super_R ||
                keyval === Gdk.KEY_Control_L || keyval === Gdk.KEY_Control_R ||
                keyval === Gdk.KEY_Alt_L || keyval === Gdk.KEY_Alt_R ||
                keyval === Gdk.KEY_Shift_L || keyval === Gdk.KEY_Shift_R)
                return Gdk.EVENT_STOP;

            if (!isValidAccel(mask, keyval))
                return Gdk.EVENT_STOP;

            const accel = Gtk.accelerator_name(keyval, mask);
            if (accel) {
                settings.set_strv(item.id, [accel]);
                dialog.close();
            }
            return Gdk.EVENT_STOP;
        });

        dialog.add_controller(controller);
        dialog.present();
    }
}
