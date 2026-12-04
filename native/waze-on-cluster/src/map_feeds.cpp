// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Robert Nisipeanu
#include "map_feeds.h"

#include <algorithm>

#include "log.h"

namespace woc {

MapFeeds::MapFeeds(const FeedConfig &base, bool cluster, bool hud, unsigned hud_fps)
    : base_(base), hud_fps_(hud_fps), cluster_on_(cluster), hud_on_(hud)
{
    base_.target = "map";
    if (base_.hud_width_pct > kHudMaxPct)
        base_.hud_width_pct = kHudMaxPct;
    follow();
}

void MapFeeds::follow()
{
    /* A feed made while the other is there starts from its newest picture:
     * the HUD's is made first, so it can still take the cluster's. */
    if (hud_on_ && !hud_) {
        FeedConfig fc = base_;
        fc.target = "hud";
        fc.rect = MapRect();   /* map_rect is the cluster's */
        fc.video.fps = hud_fps_;
        /* the HUD's frames go exact, into debt, and wait while the HUD's
         * share is in debt: no packing on the renderer's thread for the HUD */
        fc.video.pan_blocks = false;
        fc.vpp_scale = false;   /* the HUD scales whole frames */
        fc.always_packed = false;   /* and goes exact (cluster map only) */
        hud_.reset(new MapFeed(fc));
        hud_->set_gate(gate_open());
        hud_->set_stream(live_, frozen_, picture_);
        hud_->changed(id_);
        log_info("hud: on, at most %u frames a second", hud_fps_);
    }
    if (cluster_on_ != !!cluster_) {
        /* off, its connection closes: the renderer drops its layer and the
         * KOMBI shows its own content again */
        if (cluster_on_) {
            cluster_.reset(new MapFeed(base_));
            cluster_->set_stream(live_, frozen_, picture_);
            if (hud_ && hud_->latest(&copy_))
                cluster_->hold(&copy_, id_);
        } else {
            if (hud_ && hud_->picture_elsewhere() && cluster_->latest(&copy_))
                hud_->hold(&copy_, id_);
            cluster_.reset();
        }
        log_info("cluster: %s", cluster_on_ ? "on" : "off");
    }
    if (!hud_on_ && hud_) {
        /* its connection closes: the renderer drops its layer and lets the
         * HUD's slot go */
        hud_.reset();
        copy_ = std::vector<uint8_t>();
        log_info("hud: off");
    }
}

void MapFeeds::set_cluster(bool on)
{
    cluster_on_ = on;
    follow();
}

void MapFeeds::set_hud(bool on)
{
    hud_on_ = on;
    follow();
}

bool MapFeeds::wants_frames() const
{
    return cluster_ || (hud_ && hud_->takes_frames());
}

bool MapFeeds::unseen() const
{
    const bool hud = hud_ && hud_->takes_frames();
    return (cluster_ || hud) && (!cluster_ || cluster_->unseen()) && (!hud || hud_->unseen());
}

void MapFeeds::set_picture_coming(bool coming)
{
    for (MapFeed *f : {cluster_.get(), hud_.get()})
        if (f)
            f->set_picture_coming(coming);
}

void MapFeeds::set_hud_width(unsigned pct)
{
    if (pct > kHudMaxPct)
        pct = kHudMaxPct;
    base_.hud_width_pct = pct;
    if (hud_)
        hud_->set_hud_width(pct);
}

void MapFeeds::set_hud_offset(int dx, int dy)
{
    base_.hud_offset_x = dx;
    base_.hud_offset_y = dy;
    if (!hud_)
        return;
    hud_->set_hud_offset(dx, dy);
}

void MapFeeds::set_hud_keep_shown(bool keep)
{
    base_.hud_keep_shown = keep;
    if (hud_)
        hud_->set_hud_keep_shown(keep);
}

void MapFeeds::set_hud_zoom(unsigned pct)
{
    base_.hud_zoom_pct = pct;
    if (hud_)
        hud_->set_hud_zoom(pct);
}

void MapFeeds::set_hud_clear(bool on, unsigned x, unsigned y, unsigned w, unsigned h)
{
    base_.hud_clear = on;
    base_.hud_clear_x = x;
    base_.hud_clear_y = y;
    base_.hud_clear_w = w;
    base_.hud_clear_h = h;
    if (hud_)
        hud_->set_hud_clear(on, x, y, w, h);
}

void MapFeeds::set_guide_hold(bool hold)
{
    base_.guide_hold = hold;
    if (cluster_)
        cluster_->set_guide_hold(hold);
}

size_t MapFeeds::poll_fds(std::vector<pollfd> *fds) const
{
    const size_t first = fds->size();
    for (const MapFeed *f : {cluster_.get(), hud_.get()})
        if (f) {
            fds->push_back(pollfd{f->fd(), (short)(f->fd() >= 0 ? (POLLIN | (f->wants_write() ? POLLOUT : 0)) : 0), 0});
            if (f->scale_fd() >= 0)
                fds->push_back(pollfd{f->scale_fd(), POLLIN, 0});
        }
    return first;
}

bool MapFeeds::connected() const
{
    return (!cluster_ || cluster_->connected()) && (!hud_ || hud_->connected());
}

bool MapFeeds::scaling_busy() const
{
    return (cluster_ && cluster_->scaling_busy()) || (hud_ && hud_->scaling_busy());
}

void MapFeeds::set_hud_near_turn(bool on)
{
    if (on == base_.hud_near_turn)
        return;
    base_.hud_near_turn = on;
    log_info("hud: the map %s", on ? "only near turns" : "whenever the phone sends it");
    if (hud_)
        hud_->set_gate(gate_open());
}

void MapFeeds::set_turn_near(bool near, int64_t now_ms)
{
    if (near)
        near_at_ms_ = now_ms;
    if (near == near_)
        return;
    near_ = near;
    if (hud_)
        hud_->set_gate(gate_open());
}

void MapFeeds::expire_near(int64_t now_ms)
{
    if (near_ && now_ms - near_at_ms_ >= base_.hud_near_expire_ms) {
        log_warn("hud: no word of the turn for %lld ms: the map hidden until a turn is near",
                 (long long)base_.hud_near_expire_ms);
        set_turn_near(false, now_ms);
    }
}

void MapFeeds::poll(int64_t now_ms)
{
    expire_near(now_ms);
    if (cluster_)
        cluster_->poll(now_ms);
    if (hud_)
        hud_->poll(now_ms);
    feed_hud(now_ms);
}

bool MapFeeds::poll(int64_t now_ms, const std::vector<pollfd> &fds, size_t first)
{
    expire_near(now_ms);
    bool renderer_ev = false;
    auto revents_for = [&](const MapFeed *f) -> short {
        const int fd = f->fd();
        if (fd < 0)
            return 0;
        for (size_t i = first; i < fds.size(); i++)
            if (fds[i].fd == fd)
                return fds[i].revents;
        return POLLIN | POLLOUT;   /* newly created since poll_fds() */
    };
    for (MapFeed *f : {cluster_.get(), hud_.get()}) {
        if (!f)
            continue;
        const bool was_conn = f->connected();
        const short rev = revents_for(f);
        f->poll(now_ms, rev);
        if ((rev & (POLLIN | POLLHUP | POLLERR)) || f->connected() != was_conn)
            renderer_ev = true;
    }
    feed_hud(now_ms);
    return renderer_ev;
}

void MapFeeds::feed_hud(int64_t now_ms)
{
    if (cluster_ && hud_ && hud_->takes_frames() && hud_->wants_picture(now_ms) && cluster_->latest(&copy_))
        hud_->offer(&copy_, id_, now_ms);
}

int64_t MapFeeds::wake_in_ms(int64_t now_ms) const
{
    const int64_t c = cluster_ ? cluster_->wake_in_ms(now_ms) : -1, h = hud_ ? hud_->wake_in_ms(now_ms) : -1;
    return c < 0 ? h : h < 0 ? c : std::min(c, h);
}

/* The cluster's without a copy. The HUD's copy of a new picture is made
 * only when its scale is due (feed_hud), so a still map, and pictures
 * between two of its frames, cost the HUD nothing. The HUD alone takes the
 * frame itself. */
void MapFeeds::offer(std::vector<uint8_t> *atlas, uint64_t id, int64_t now_ms)
{
    id_ = id;
    if (!cluster_) {
        if (hud_ && hud_->takes_frames())
            hud_->offer(atlas, id, now_ms);
        return;
    }
    cluster_->offer(atlas, id, now_ms);
    if (hud_)
        hud_->changed(id);
    feed_hud(now_ms);
}

void MapFeeds::offer_part(std::vector<uint8_t> *atlas, uint64_t id, const OutputPart &part, int64_t now_ms)
{
    id_ = id;
    if (cluster_)
        cluster_->offer_part(atlas, id, part, now_ms);
}

void MapFeeds::repeat(uint64_t id, int64_t now_ms)
{
    id_ = id;
    if (cluster_)
        cluster_->repeat(id, now_ms);
    if (hud_)
        hud_->repeat(id, now_ms);
    feed_hud(now_ms);
}

void MapFeeds::set_stream(bool live, bool frozen, Picture picture)
{
    live_ = live;
    frozen_ = frozen;
    picture_ = picture;
    if (cluster_)
        cluster_->set_stream(live, frozen, picture);
    if (hud_)
        hud_->set_stream(live, frozen, picture);
}

FeedStatus MapFeeds::status(const std::string &decode, const std::string &stream) const
{
    FeedStatus s;
    if (cluster_) {
        s = cluster_->status(decode, stream);
    } else {
        s.state = "off";
        s.target = base_.target;
        s.page = decode;
        s.guide_hold = base_.guide_hold;
    }
    s.cluster = cluster_on_;
    s.hud = hud_on_;
    if (!hud_) {
        s.hud_state = "off";
    } else {
        const FeedStatus h = hud_->status(decode, stream);
        s.hud_state = h.disabled ? "disabled" : h.state;
        /* a live picture the gate keeps off the HUD */
        if (!h.disabled && !gate_open() && live_ && !frozen_ && picture_ == Picture::Shown)
            s.hud_state = "turn_wait";
        if (!cluster_) {
            s.upload_cap_kb = h.upload_cap_kb;
            s.upload_reason = h.upload_reason;
        }
    }
    s.hud_width_pct = base_.hud_width_pct;
    s.hud_keep_shown = base_.hud_keep_shown;
    s.hud_zoom_pct = base_.hud_zoom_pct;
    s.hud_zoom_used = hud_ ? hud_->hud_zoom_used() : base_.hud_zoom_pct;
    s.hud_clear = base_.hud_clear;
    /* the speed patch where the HUD's feed holds it, inside the HUD's scene */
    if (hud_) {
        const MapRect c = hud_->hud_clear_at();
        s.hud_clear_x = c.x;
        s.hud_clear_y = c.y;
        s.hud_clear_w = c.w;
        s.hud_clear_h = c.h;
    } else {
        s.hud_clear_x = base_.hud_clear_x;
        s.hud_clear_y = base_.hud_clear_y;
        s.hud_clear_w = base_.hud_clear_w;
        s.hud_clear_h = base_.hud_clear_h;
    }
    s.hud_near_turn = base_.hud_near_turn;
    s.hud_gate = gate_open();
    s.hud_near_m = base_.hud_near_m;
    s.hud_offset_x = hud_ ? hud_->hud_offset_x() : base_.hud_offset_x;
    s.hud_offset_y = hud_ ? hud_->hud_offset_y() : base_.hud_offset_y;
    return s;
}

void MapFeeds::request_report()
{
    if (cluster_)
        cluster_->request_report();
    if (hud_)
        hud_->request_report();
}

std::string MapFeeds::report() const
{
    return (cluster_ ? cluster_->report() : std::string()) + (hud_ ? "--- hud\n" + hud_->report() : std::string());
}

}  // namespace woc
