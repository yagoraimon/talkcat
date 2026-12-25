/*
 * TalkcatLive settings
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

export const DEFAULT_BROKERS = "mqtts://broker.emqx.io:8883, mqtts://broker.hivemq.com:8883";

export const settings = definePluginSettings({
    password: {
        type: OptionType.STRING,
        description: "Senha da sala (igual para todos os amigos). Use uma senha longa e aleatória.",
        default: "",
        onChange: () => (globalThis as any).Vencord?.Plugins?.plugins?.TalkcatLive?.reconfigure?.()
    },
    guildId: {
        type: OptionType.STRING,
        description: "ID do servidor do Discord (botão direito no servidor → Copiar ID). Vazio = sala global.",
        default: "",
        onChange: () => (globalThis as any).Vencord?.Plugins?.plugins?.TalkcatLive?.reconfigure?.()
    },
    brokers: {
        type: OptionType.STRING,
        description: "Brokers MQTT só para os PCs se encontrarem (separados por vírgula). Ex.: mqtts://meu.servidor:8883",
        default: DEFAULT_BROKERS,
        onChange: () => (globalThis as any).Vencord?.Plugins?.plugins?.TalkcatLive?.reconfigure?.()
    },
    stun: {
        type: OptionType.STRING,
        description: "Servidores STUN (separados por vírgula)",
        default: "stun:stun.l.google.com:19302, stun:stun.cloudflare.com:3478"
    },
    turnUrl: {
        type: OptionType.STRING,
        description: "Servidor TURN opcional (só usado se a conexão direta falhar). Ex.: turn:meu.servidor:3478",
        default: ""
    },
    turnUser: { type: OptionType.STRING, description: "Usuário do TURN", default: "" },
    turnPass: { type: OptionType.STRING, description: "Senha do TURN", default: "" },
    maxViewers: {
        type: OptionType.NUMBER,
        description: "Máximo de espectadores por transmissão",
        default: 5
    },
    bitrateKbps: {
        type: OptionType.NUMBER,
        description: "Bitrate máximo do vídeo por espectador (kbps). Seu upload precisa aguentar este valor × número de espectadores.",
        default: 8000
    },
    priority: {
        type: OptionType.SELECT,
        description: "Quando a rede aperta: manter a nitidez (cai o FPS) ou manter a fluidez (cai a resolução)",
        options: [
            { label: "Nitidez (recomendado para tela e texto)", value: "resolution", default: true },
            { label: "Fluidez (recomendado para jogos rápidos)", value: "fps" }
        ]
    },
    codec: {
        type: OptionType.SELECT,
        description: "Codec de vídeo. Automático prefere H.264 (usa a placa de vídeo), depois VP9 e VP8.",
        options: [
            { label: "Automático", value: "auto", default: true },
            { label: "H.264", value: "h264" },
            { label: "VP9", value: "vp9" },
            { label: "AV1", value: "av1" },
            { label: "VP8", value: "vp8" }
        ]
    }
});
