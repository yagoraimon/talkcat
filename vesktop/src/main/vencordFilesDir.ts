/*
 * Vesktop, a desktop app aiming to give you a snappier Discord Experience
 * Copyright (c) 2025 Vendicated and Vesktop contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { app } from "electron";
import { join } from "path";

import { SESSION_DATA_DIR } from "./constants";
import { State } from "./settings";

// TalkCat: Vencord (with our plugin) is built locally and shipped with the app, never downloaded
export const BUNDLED_VENCORD_DIR = process.env.TALKCAT_VENCORD_DIR || (app.isPackaged ? join(process.resourcesPath, "vencord") : "");

// this is in a separate file to avoid circular dependencies
export const VENCORD_FILES_DIR = BUNDLED_VENCORD_DIR || State.store.vencordDir || join(SESSION_DATA_DIR, "vencordFiles");
