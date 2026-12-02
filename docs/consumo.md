# Consumo

Lo que costó en Claude Code cada comando de odd que no es un spec o un fix (init, explorar, mapa de specs, diseño, publicación…). Lo escriben solos los hooks del plugin al terminar cada respuesta; no se edita a mano. El trabajo en la rama de un spec o de un fix va en la sección **Consumo** de su documento.

Solo cuenta las sesiones de la computadora donde se trabajó. El costo aparece si existe `.claude/odd-precios.json`.

## init adoptar — 2026-12-02

<!-- odd-consumo:init-adoptar:2026-12-02T22:17:01.864Z -->
Sesión `685a6da1`, de 2026-12-02T22:17:01.864Z a 2026-12-02T22:20:46.563Z (UTC). Plugin odd 0.2.0.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 11 | 89,413 | 917,519 | 5,672 | 3 | $0.74 |
| **Total** | claude-opus-5-5 | 11 | 89,413 | 917,519 | 5,672 |  | $0.74 |

**Costo estimado total:** $0.74 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"comando","comando":"init adoptar","version":"0.2.0","desde":"2026-12-02T22:17:01.864Z","hasta":"2026-12-02T22:20:46.563Z","respuestas":11,"entrada":26,"escrituraCache":89387,"lecturaCache":917519,"salida":5672,"minutos":3,"costo":0.7439828,"porModelo":{"claude-opus-5-5":{"respuestas":11,"entrada":26,"escrituraCache":89387,"lecturaCache":917519,"salida":5672}}} -->
<!-- /odd-consumo:init-adoptar:2026-12-02T22:17:01.864Z -->

## spec 001 — 2026-12-02

<!-- odd-consumo:spec-001:2026-12-02T23:10:13.163Z -->
Sesión `685a6da1`, desde 2026-12-02T23:10:13.163Z (UTC), en curso. Plugin odd 0.2.0.

| Quién | Modelo | Respuestas | Entrada (sin caché + escritura) | Lectura de caché | Salida | Minutos activos | Costo estimado (USD) |
| ----- | ------ | ---------- | ------------------------------- | ---------------- | ------ | --------------- | -------------------- |
| Sesión principal | claude-opus-5-5 | 45 | 85,723 | 9,039,953 | 44,957 | 20 | $3.14 |
| odd:implementador: T2 web app shell | claude-sonnet-5-5 | 9 | 30,595 | 192,426 | 7,570 | 2 | $0.17 |
| odd:auxiliar: T3 docs for spec 001 | claude-haiku-5-5 | 19 | 49,896 | 685,628 | 13,034 | 2 | $0.02 |
| **Total** | claude-opus-5-5 | 45 | 85,723 | 9,039,953 | 44,957 |  | $3.14 |
| **Total** | claude-sonnet-5-5 | 9 | 30,595 | 192,426 | 7,570 |  | $0.17 |
| **Total** | claude-haiku-5-5 | 19 | 49,896 | 685,628 | 13,034 |  | $0.02 |

**Costo estimado total:** $3.33 (precios del 2026-12-02 de `.claude/odd-precios.json`).
<!-- odd-datos:{"tipo":"comando","comando":"spec 001","version":"0.2.0","desde":"2026-12-02T23:10:13.163Z","hasta":null,"respuestas":73,"entrada":152,"escrituraCache":166062,"lecturaCache":9918007,"salida":65561,"minutos":20,"costo":3.3266800300000003,"porModelo":{"claude-opus-5-5":{"respuestas":45,"entrada":96,"escrituraCache":85627,"lecturaCache":9039953,"salida":44957},"claude-sonnet-5-5":{"respuestas":9,"entrada":18,"escrituraCache":30577,"lecturaCache":192426,"salida":7570},"claude-haiku-5-5":{"respuestas":19,"entrada":38,"escrituraCache":49858,"lecturaCache":685628,"salida":13034}}} -->
<!-- /odd-consumo:spec-001:2026-12-02T23:10:13.163Z -->
