import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

const ACTIONS = [
    {id: 'open-audio-output', type: 'submenu'},
    {id: 'open-audio-input', type: 'submenu'},
    {id: 'open-wifi', type: 'submenu'},
    {id: 'open-bluetooth', type: 'submenu'},
    {id: 'open-power', type: 'submenu'},
    {id: 'toggle-dnd', type: 'toggle'},
    {id: 'toggle-dark-mode', type: 'toggle'},
    {id: 'toggle-night-light', type: 'toggle'},
];

const CONFLICT_CANDIDATES = [
    {schema: 'org.gnome.shell.keybindings', key: 'toggle-message-tray'},
    {schema: 'org.gnome.shell.keybindings', key: 'focus-active-notification'},
    {schema: 'org.gnome.shell.keybindings', key: 'toggle-quick-settings'},
    {schema: 'org.gnome.mutter.keybindings', key: 'switch-monitor'},
    {schema: 'org.gnome.desktop.wm.keybindings', key: 'show-desktop'},
];

function normalizeAccel(accel) {
    if (!accel || typeof accel !== 'string')
        return '';
    const tokens = accel.match(/<[^>]+>|[^<>]+/g);
    if (!tokens || tokens.length === 0)
        return accel.toLowerCase();

    const mods = [];
    let key = '';
    for (const token of tokens) {
        if (token.startsWith('<') && token.endsWith('>')) {
            const m = token.slice(1, -1).toLowerCase();
            if (m === 'control' || m === 'ctrl')
                mods.push('<ctrl>');
            else if (m === 'primary')
                mods.push('<ctrl>');
            else if (m === 'super' || m === 'mod4')
                mods.push('<super>');
            else if (m === 'alt' || m === 'mod1')
                mods.push('<alt>');
            else if (m === 'shift')
                mods.push('<shift>');
            else
                mods.push(`<${m}>`);
        } else {
            key = token.toLowerCase();
        }
    }
    mods.sort();
    return `${mods.join('')}${key}`;
}

export default class QuickShortcutsExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._boundKeys = new Set();
        this._savedConflicts = new Map();
        this._pendingOpenId = 0;
        this._settingsSignalIds = [];
        this._rebindPending = false;

        this._registerShortcuts();

        const signalId = this._settings.connect('changed', (_settings, key) => {
            if (key === 'show-osd')
                return;
            if (this._rebindPending)
                return;
            this._rebindPending = true;
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                this._rebindPending = false;
                if (!this._settings)
                    return GLib.SOURCE_REMOVE;
                this._unregisterShortcuts();
                this._restoreConflicts();
                this._registerShortcuts();
                return GLib.SOURCE_REMOVE;
            });
        });
        this._settingsSignalIds.push(signalId);
    }

    disable() {
        if (this._pendingOpenId) {
            GLib.Source.remove(this._pendingOpenId);
            this._pendingOpenId = 0;
        }

        if (this._settings) {
            for (const id of this._settingsSignalIds)
                this._settings.disconnect(id);
        }
        this._settingsSignalIds = [];

        this._unregisterShortcuts();
        this._restoreConflicts();

        this._settings = null;
    }

    _registerShortcuts() {
        if (!this._settings)
            return;

        const enabledAccels = new Set();
        const activeActions = [];

        for (const action of ACTIONS) {
            const enabled = this._settings.get_boolean(`${action.id}-enabled`);
            if (!enabled)
                continue;
            const accels = this._settings.get_strv(action.id);
            if (!accels || accels.length === 0)
                continue;
            for (const accel of accels) {
                const norm = normalizeAccel(accel);
                if (norm)
                    enabledAccels.add(norm);
            }
            activeActions.push(action);
        }

        if (this._settings.get_boolean('resolve-conflicts'))
            this._releaseConflicts(enabledAccels);

        const mode = Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW;

        for (const action of activeActions) {
            try {
                Main.wm.addKeybinding(
                    action.id,
                    this._settings,
                    Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
                    mode,
                    () => this._handleAction(action)
                );
                this._boundKeys.add(action.id);
            } catch (e) {
                logError(e, `[quick-shortcuts] Error al registrar atajo ${action.id}`);
            }
        }
    }

    _unregisterShortcuts() {
        for (const id of this._boundKeys) {
            try {
                Main.wm.removeKeybinding(id);
            } catch (_e) {
                // ignore if already removed
            }
        }
        this._boundKeys.clear();
    }

    _releaseConflicts(targetAccels) {
        if (targetAccels.size === 0)
            return;

        const schemaSource = Gio.SettingsSchemaSource.get_default();
        if (!schemaSource)
            return;

        for (const candidate of CONFLICT_CANDIDATES) {
            const schema = schemaSource.lookup(candidate.schema, true);
            if (!schema || !schema.has_key(candidate.key))
                continue;

            const settings = new Gio.Settings({schema_id: candidate.schema});
            const current = settings.get_strv(candidate.key);
            if (!current || current.length === 0)
                continue;

            const filtered = current.filter(accel => !targetAccels.has(normalizeAccel(accel)));
            if (filtered.length !== current.length) {
                const mapKey = `${candidate.schema}:${candidate.key}`;
                if (!this._savedConflicts.has(mapKey)) {
                    this._savedConflicts.set(mapKey, {
                        settings,
                        key: candidate.key,
                        original: [...current],
                    });
                }
                settings.set_strv(candidate.key, filtered);
            }
        }
    }

    _restoreConflicts() {
        for (const entry of this._savedConflicts.values()) {
            try {
                entry.settings.set_strv(entry.key, entry.original);
            } catch (e) {
                logError(e, `[quick-shortcuts] Error al restaurar ${entry.key}`);
            }
        }
        this._savedConflicts.clear();
    }

    _handleAction(action) {
        if (action.type === 'submenu')
            this._toggleQuickSettingsSubmenu(action.id);
        else
            this._runQuickToggle(action.id);
    }

    _findMenuInIndicator(indicator) {
        if (!indicator)
            return null;
        if (Array.isArray(indicator.quickSettingsItems)) {
            for (const item of indicator.quickSettingsItems) {
                if (item?.menu)
                    return item.menu;
            }
        }
        return null;
    }

    _getSubmenu(qs, actionId) {
        switch (actionId) {
        case 'open-audio-output':
            return qs._volumeOutput?._output?.menu ?? this._findMenuInIndicator(qs._volumeOutput);
        case 'open-audio-input':
            return qs._volumeInput?._input?.menu ?? this._findMenuInIndicator(qs._volumeInput);
        case 'open-wifi':
            return qs._network?._wirelessToggle?.menu ?? this._findMenuInIndicator(qs._network);
        case 'open-bluetooth':
            return this._findMenuInIndicator(qs._bluetooth);
        case 'open-power':
            return qs._powerProfiles?._powerProfilesToggle?.menu ?? this._findMenuInIndicator(qs._powerProfiles);
        default:
            return null;
        }
    }

    _toggleQuickSettingsSubmenu(actionId) {
        const qs = Main.panel.statusArea?.quickSettings;
        if (!qs?.menu)
            return;

        const targetMenu = this._getSubmenu(qs, actionId);
        if (!targetMenu) {
            this._showOsd('dialog-information-symbolic', 'Submenú no disponible');
            return;
        }

        if (this._pendingOpenId) {
            GLib.Source.remove(this._pendingOpenId);
            this._pendingOpenId = 0;
        }

        if (qs.menu.isOpen && targetMenu.isOpen) {
            qs.menu.close();
            return;
        }

        if (!qs.menu.isOpen)
            qs.menu.open(BoxPointer.PopupAnimation.FADE);

        this._pendingOpenId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 40, () => {
            this._pendingOpenId = 0;
            const liveQs = Main.panel.statusArea?.quickSettings;
            const liveTarget = liveQs ? this._getSubmenu(liveQs, actionId) : null;
            if (liveQs?.menu?.isOpen && liveTarget && !liveTarget.isOpen)
                liveTarget.open(BoxPointer.PopupAnimation.FADE);
            return GLib.SOURCE_REMOVE;
        });
    }

    _runQuickToggle(actionId) {
        try {
            if (actionId === 'toggle-dnd') {
                const s = new Gio.Settings({schema_id: 'org.gnome.desktop.notifications'});
                const nextShowBanners = !s.get_boolean('show-banners');
                s.set_boolean('show-banners', nextShowBanners);
                const dndOn = !nextShowBanners;
                this._showOsd(
                    dndOn ? 'notifications-disabled-symbolic' : 'preferences-system-notifications-symbolic',
                    dndOn ? 'No molestar: activado' : 'No molestar: desactivado'
                );
            } else if (actionId === 'toggle-dark-mode') {
                const s = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
                const isDark = s.get_string('color-scheme') === 'prefer-dark';
                const nextScheme = isDark ? 'default' : 'prefer-dark';
                s.set_string('color-scheme', nextScheme);
                this._showOsd(
                    !isDark ? 'weather-clear-night-symbolic' : 'weather-clear-symbolic',
                    !isDark ? 'Modo oscuro: activado' : 'Modo claro: activado'
                );
            } else if (actionId === 'toggle-night-light') {
                const s = new Gio.Settings({schema_id: 'org.gnome.settings-daemon.plugins.color'});
                const next = !s.get_boolean('night-light-enabled');
                s.set_boolean('night-light-enabled', next);
                this._showOsd(
                    'night-light-symbolic',
                    next ? 'Luz nocturna: activada' : 'Luz nocturna: desactivada'
                );
            }
        } catch (e) {
            logError(e, `[quick-shortcuts] Error ejecutando ${actionId}`);
        }
    }

    _showOsd(iconName, label) {
        if (!this._settings?.get_boolean('show-osd'))
            return;
        try {
            const icon = Gio.ThemedIcon.new(iconName);
            Main.osdWindowManager.showAll(icon, label);
        } catch (_e) {
            // OSD fallback silently ignored if unavailable
        }
    }
}
