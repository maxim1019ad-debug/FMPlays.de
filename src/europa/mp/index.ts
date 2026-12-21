// Einstieg in den Mehrspieler-Teil von "Europa-Krone" (Mehrspieler v0.6).
export const MP_VERSION = 'v0.6';
export { erstelleMehrspielerSession } from './session.ts';
export {
  lobbyRaumFinden,
  lobbyStatusSetzen,
  spielerInfosBauen,
  type LobbyRaumInfo,
} from './lobby.ts';
export type {
  BefehlEingabe,
  FehlerHandler,
  MehrspielerOptionen,
  MehrspielerSession,
  MehrspielerStand,
  SpielerHandler,
  SpielerInfo,
  StandHandler,
} from './typen.ts';
