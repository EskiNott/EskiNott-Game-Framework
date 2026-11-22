import { startDesktop } from '@eskinott/game-framework/desktop';
import { game, presentation, steamAppId } from '../game';

const configuredAppId = process.env.ESKINOTT_STEAM_APP_ID;
startDesktop(presentation.title, game, configuredAppId ? Number(configuredAppId) : steamAppId);
