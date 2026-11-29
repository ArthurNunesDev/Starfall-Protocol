import { Game } from "./core/Game.js";
import { ScreenManager } from "./ui/ScreenManager.js";
import { StartupScreen } from "./ui/StartupScreen.js";
import { MainMenu } from "./ui/MainMenu.js";
import { MenuBackdrop } from "./ui/MenuBackdrop.js";
import { mountPixelLogo } from "./ui/PixelLogo.js";
import { watchStickyBars } from "./ui/stickyActions.js";
import { PlayerProfile } from "./core/PlayerProfile.js";
import { GuestGame } from "./net/GuestGame.js";
import { MultiplayerController } from "./net/MultiplayerController.js";
import { SettingsScreen } from "./ui/SettingsScreen.js";
import { TouchControls } from "./ui/TouchControls.js";
import { startMusicDirector } from "./audio/musicDirector.js";
import { startUiSounds } from "./audio/uiSounds.js";

const canvas = document.querySelector("#game-canvas");
if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error("Canvas principal do jogo não encontrado.");
}

const screenManager = new ScreenManager();
new SettingsScreen();
new TouchControls(document.querySelector(".game-viewport"));
const playerProfile = new PlayerProfile();
const game = new Game(canvas, playerProfile, () => screenManager.show("death-screen"));
const guestGame = new GuestGame(canvas);
const multiplayer = new MultiplayerController({ screenManager, game, guestGame, profile: playerProfile });
new MainMenu(screenManager, game, playerProfile, multiplayer);
new MenuBackdrop(document.querySelector("#menu-backdrop"), document.querySelector("[data-backdrop-caption]"));
mountPixelLogo(document.querySelector("#startup-title"), { maxWidth: 640 });
mountPixelLogo(document.querySelector("#main-title"), { maxWidth: 560 });
watchStickyBars();
startUiSounds();
startMusicDirector();

const startupScreen = new StartupScreen(screenManager);
await Promise.all([game.loadAssets(), guestGame.loadAssets()]);

if (multiplayer.consumeInviteLink()) {
  // Aberto por um link de sala ou de convite: vai direto ao multijogador.
} else if (game.restoreSession()) {
  screenManager.show("game-screen", { announce: false });
  game.start();
} else {
  screenManager.show("startup-screen", { announce: false });
  startupScreen.start();
}