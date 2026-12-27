// Stellt der Oberfläche (js/ui.js) den Mehrspieler bereit. Lädt dieses Modul nicht, bleibt das Spiel allein spielbar.
import { LIMITS, Party } from './party.js';
import { cleanCode, relayRunning } from './room.js';

window.fmNet = Object.assign(new Party(), { limits: LIMITS, cleanCode, probe: relayRunning });
dispatchEvent(new Event('fm-net'));
