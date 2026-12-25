// Fetches the pinned Vencord, adds the TalkCat plugin and builds it into ./vencord/dist (used by Vesktop's packaging).
import { execSync } from "node:child_process";
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const VENCORD_COMMIT = "39263b01c71bc93d0c31dab5df4d28dfc99f29aa";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const vencord = join(root, "vencord");
const run = (cmd, cwd = vencord) => execSync(cmd, { cwd, stdio: "inherit" });

if (!existsSync(join(vencord, ".git"))) {
    run(`git init -q "${vencord}"`, root);
    run("git remote add origin https://github.com/Vendicated/Vencord.git");
}
run(`git fetch -q --depth 1 origin ${VENCORD_COMMIT}`);
run(`git checkout -q ${VENCORD_COMMIT}`);

const plugin = join(vencord, "src", "userplugins", "talkcatLive");
rmSync(plugin, { recursive: true, force: true });
cpSync(join(root, "plugin", "talkcatLive"), plugin, { recursive: true });

run("pnpm install --frozen-lockfile");
run("pnpm test:ts");
run("pnpm build");
