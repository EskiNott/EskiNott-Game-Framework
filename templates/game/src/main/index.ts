import { startDesktop } from '@eskinott/game-framework/desktop';
import manifest from '../../package.json' with { type: 'json' };
import { game, steamAppId } from '../game';

const configuredAppId = process.env.ESKINOTT_STEAM_APP_ID;
startDesktop(manifest.build.productName, { ...game, id: manifest.name },
  configuredAppId ? Number(configuredAppId) : steamAppId, game.id);
