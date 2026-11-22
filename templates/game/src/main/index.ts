import { desktopInspectionLevel, startDesktop } from '@eskinott/game-framework/desktop';
import manifest from '../../package.json' with { type: 'json' };
import { game, steamAppId } from '../game';
import { readLevel } from '../levels';

const configuredAppId = process.env.ESKINOTT_STEAM_APP_ID;
const inspectionLevel = desktopInspectionLevel();
const level = inspectionLevel === undefined ? game : readLevel(inspectionLevel);
startDesktop(manifest.build.productName, { ...level, id: manifest.name },
  configuredAppId ? Number(configuredAppId) : steamAppId, level.id);
