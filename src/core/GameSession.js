const STORAGE_KEY = "starfall-protocol:active-session";
const SESSION_VERSION = 1;

export class GameSession {
  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;

      const session = JSON.parse(raw);
      const isValid = session
        && session.version === SESSION_VERSION
        && session.status === "running"
        && Number.isFinite(session.elapsedTime)
        && session.elapsedTime >= 0
        && Number.isFinite(session.player?.x)
        && Number.isFinite(session.player?.y)
        && Number.isFinite(session.camera?.x)
        && Number.isFinite(session.camera?.y);

      if (!isValid) {
        this.clear();
        return null;
      }

      return session;
    } catch (error) {
      this.clear();
      return null;
    }
  }

  // Resumo da partida salva para o botão "Continuar" do menu (ou null).
  summary() {
    const session = this.load();
    if (!session) return null;
    return {
      characterId: session.characterId || "operator-01",
      mapId: session.mapId || "containment",
      mapSizeId: session.mapSizeId || "medium",
      elapsedTime: session.elapsedTime,
      wave: Number.isFinite(session.experience?.wave) ? session.experience.wave : 1,
      level: Number.isFinite(session.experience?.level) ? session.experience.level : 1,
      kills: Number.isFinite(session.experience?.kills) ? session.experience.kills : 0,
    };
  }

  save(session) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: SESSION_VERSION,
        status: "running",
        elapsedTime: session.elapsedTime,
        characterId: session.characterId || "operator-01",
        loadout: session.loadout && typeof session.loadout === "object" ? session.loadout : null,
        mapId: session.mapId || "containment",
        mapSizeId: session.mapSizeId || "medium",
        experience: session.experience && typeof session.experience === "object" ? session.experience : null,
        augments: session.augments && typeof session.augments === "object" ? session.augments : null,
        score: session.score && typeof session.score === "object" ? session.score : null,
        player: {
          x: session.player.x,
          y: session.player.y,
        },
        camera: {
          x: session.camera.x,
          y: session.camera.y,
        },
      }));
      return true;
    } catch (error) {
      return false;
    }
  }

  clear() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      // A indisponibilidade do armazenamento não deve interromper a partida.
    }
  }
}
