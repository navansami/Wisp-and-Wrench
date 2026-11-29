import { startAnalytics } from "./analytics";
import { Game } from "./game";
import { loadModels } from "./models";
import { Screens } from "./screens";

startAnalytics();

const canvas = document.getElementById("game") as HTMLCanvasElement;
const ui = document.getElementById("ui") as HTMLDivElement;

async function boot() {
  const loading = new Screens(ui);
  loading.loading();
  try {
    const models = await loadModels(f => loading.progress(f * 0.8, "Loading machines…"));
    loading.progress(0.9, "Building the city…");
    await new Promise(r => setTimeout(r, 30));
    loading.hide();
    const game = new Game(canvas, ui, models);
    (window as unknown as { game: Game }).game = game; // handy for debugging
    requestAnimationFrame(game.tick);
  } catch (err) {
    console.error(err);
    loading.progress(1, "Failed to start. Your browser may not support WebGL.");
  }
}

boot();
