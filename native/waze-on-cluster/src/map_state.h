// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Robert Nisipeanu
/* Where the map shows and the HUD map's size, place, whether it stays
 * shown over BMW's pop-ups, its zoom, its speed patch, whether it shows only
 * near turns and how far before a turn, as the app chose them: cluster, hud,
 * hud_width_pct, hud_offset_x, hud_offset_y, hud_keep_shown, hud_zoom_pct,
 * hud_clear, hud_clear_x, hud_clear_y, hud_clear_w, hud_clear_h,
 * hud_near_turn and hud_near_m, which patchd saves in map_state_file
 * (key = value lines).
 * Each valid value replaces the configuration's; one out of range, another
 * key or a line that does not read is left out with a warning, as is a file
 * that cannot be read. */
#ifndef WOC_MAP_STATE_H
#define WOC_MAP_STATE_H

#include <string>

#include "config.h"

namespace woc {

/* The keys map_state_file holds. */
extern const char *const kMapStateKeys[14];

void load_map_state(cld::Config *cfg, const std::string &path);

}  // namespace woc

#endif
