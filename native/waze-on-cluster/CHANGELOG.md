# Changelog

## Unreleased

## 3.0.0

From 3.0.0 on this fork publishes its own releases, numbered above every
upstream release so the Store does not take upstream's in their place.
3.0.0 builds on upstream's 0.14.28.

HUD defaults tuned on a 5 Series G30 LCI: the HUD map 100 % of the HUD's
width, 40 px down, which takes the phone's arrival-time card below what the
HUD shows, and hidden behind BMW's speed (250x90 at 110,320). Settings you
saved stay as they are.

The HUD map can be zoomed in, 100 to 250 %, from the app's Map zoom
slider: it shows the middle of the map, never scaled up, and each driver
profile keeps its own zoom. 100 % (the default) shows the whole map as
before.

The HUD map can be up to 135 % of the HUD's width (85 % before; on some
cars the HUD already cuts the map's sides above 85 %). Above 100 % it keeps
its shape and the HUD's edges cut its sides; at 135 % it fills the HUD's
height. There the horizontal position slides which part of the map shows,
and the zoom is held to what the map's width allows. Up to 85 % nothing
changes. Needs the head unit's scaler (hud_scale_down); without it the map
is at most 100 % wide. Earlier releases leave out a driver profile saved
with the map above 100 % wide: set Map size to 100 % or less before going
back to one.

The HUD map can be hidden behind BMW's speed: hud_clear makes it black in a
rectangle of the HUD's 800x480 scene (hud_clear_x, hud_clear_y, hud_clear_w,
hud_clear_h; 250x90 at 110,320 by default, a G30 LCI's speed and
speed-limit sign), feathered at its edges. The rectangle stays put when the
map moves or changes size. Off by default; the app's Hide map behind BMW's
speed checkbox and Speed area buttons set it, saved per driver profile.
Needs the head unit's scaler (hud_scale_down). On the F Series HUD
(480x240) the rectangle is held inside its smaller scene, and the app's
Speed area row shows where it is.

The HUD map can show only near turns: hidden until the app says a turn is
near, and hidden again when the turn is past. The app's Show HUD map only
near turns checkbox and its Show from slider (200 m to 2 km) are saved per
driver profile. Off by default; the cluster's map is not affected.

The phone draws the cluster map at 1632x720, as wide as an app hosting the
map on the panel (Cockpit+'s FullView) shows it between the dials. With no
such app the cluster's own map area shows the picture's middle, near the
size it had before. `tex_size = 1088x480` in the conf brings back the
picture the map area showed whole. It needs the cluster-render released
with it, which takes pictures of that size. Ported from Cockpit+
(Hyperionism/idrive7-cockpit-plus).

CarPlay's patch tells the iPhone the size the conf's `tex_size` names:
1632x720 at 250x110 mm, with the turn and arrival-time cards inside 620x410
at 506,149, clear of Cockpit+'s bezel fade, or 1088x480 as before. Every
plan follows it, the Patch button's, an update's and boot recovery's, and
patchd's status says which (`plan_res`, `plan_safe`). A patch made for the
other size, Cockpit+'s FullView one included, shows as Update needed.

CarPlay: recent Google Maps (tested with 26.46.1) shows its turn card on the
cluster, centred at the top, with the arrival-time card at the bottom. Before,
the card was missing, or in the top-left corner and drawn large. The patch
tells the iPhone a larger cluster size and gives its cards a taller area;
an update applies it again, in effect from the next head-unit start.

The phone's turn card and arrival-time card on CarPlay's cluster map are
now one setting, on by default as before: the app's Turn and arrival cards
on the cluster checkbox turns both off, and CarPlay then asks the phone for
its map-only cluster page. A change waits for the next head-unit start;
CarPlay keeps running until then, so audio and navigation are not cut. The
choice the fork's 0.10.20-0.10.21 saved is kept, and a carplay those
releases patched in the file with either page is put back as it ships.

## 0.14.28

Android Auto started again after a crash keeps touch and iDrive controller input.

## 0.14.27

A patch stays on through normal drives and the Store's restarts: a start in which CarPlay or Android Auto ran its patch healthy for a minute counts as a good start, with or without a shutdown record and whatever the head unit's clock read, unless a crash restarted the head unit, and a restart the Store asks for never counts. Boot recovery turns a patch off after five failed starts (three for a patch not yet proven on the car), and at CarPlay's second crash it sees in one start (the first for a patch not yet proven). Restart loops are caught: crashes, restart records, and starts that reset before the patch ran a healthy minute.

## 0.14.26

The HUD map fits the F Series HUD (480x240) once the cluster renderer finds it: the map is placed again for the HUD size the renderer reports when it reconnects.

## 0.14.25

When the car's clock is behind the time the deploy tool last wrote the head unit's restart list (the clock was set back, or reset by a battery disconnect), CarPlay starts again after something other than the tool killed it (such as running out of memory), and Android Auto after it ends, instead of staying off until the next start.

## 0.14.24

On cold starts where the head unit's wall clock is set a few seconds into boot, boot recovery waits briefly for the clock before counting the previous start and arming the patch, so normal parked stops with no shutdown record stay recognised and do not remove a working CarPlay or Android Auto patch.

## 0.14.23

The cluster and HUD map flush late paced frames and idle frames on time on iDrive 7 instead of waiting for the next packet to arrive.

## 0.14.22

Maps on the cluster and HUD use less CPU, memory, and flash wear while streaming and idling, with faster HUD and hosted-map scaling, smaller installed binaries, and fixes for mismatched-size frames, hosted-map scaling warnings, and Save logs memory spikes.

## 0.14.21

The cluster and HUD map update with lower latency and less CPU and flash wear, and installing or updating patches runs faster and handles clock jumps more reliably.

## 0.14.20

Android Auto reads the copy of aapd.conf with the cluster geometry in
place of `/etc/aapd.conf` without a change to aapd's code, so an aapd
build whose path to that file looks different is no longer refused.
Android Auto is refused only where a part the map needs is not found;
an aapd build whose place to ask for the map again on reconnect is in a
form the patch does not know is patched without it. A downgrade to an
earlier release leaves Android Auto as it ships until that release plans
its own patch.

## 0.14.19

A car whose cluster coding cannot be read is patched as a car coded 7,
on trial. A car coded otherwise is not patched and its Status says why:
on a cluster coded 9 or 10 CarPlay and Android Auto show the map
themselves (`Built in`; an earlier patch of ours goes back so theirs
takes over), a car coded 0 has no cluster display, and on any other
cluster the map's slot, made for the one coded 7, does not fit. A patch
made for another coding than the car now reads is planned again at the
next head-unit start, and on such a car it goes. After a car software
update replaces CarPlay or aapd, they run as they ship until the next
install or Patch, which drops an earlier release's backup of the
replaced build and patches the new one.

Android Auto is patched on aapd builds without the place where the map
is asked for as the phone sets the cluster display up. There, the map
does not come back after the phone reconnects until a route starts it.

## 0.14.18

On a car not coded for the CarPlay cluster map, a map patch that CarPlay's
Patch button applied with a release before 0.11.0 stays on after updating;
it showed `Not supported on this car` until Patch was pressed again.

A patch stays on when the head unit goes off with no shutdown record (a
power cut, or a switch-off whose record was lost) and stays off 3 minutes
or more, also after a short drive; a patch that keeps the head unit
restarting is still removed. Save logs includes a log of how
each head-unit start was counted, kept across restarts.

## 0.14.17

While the map is not seen (the cluster showing other content in its
slot or the slot locked, the HUD giving way to BMW's lists, or the app
hosting it hiding it, also a cluster theme on a page without the map),
the head unit makes one map picture a second instead of one for every
frame and sends none, and the HUD map is not scaled. The phone's stream is
still decoded, so the map is back with its newest picture the moment it
is seen again; with the cluster-render released with it, that picture is
the first one the cluster draws.

## 0.14.16

A map setting the app saves for one driver profile goes into that
profile's settings only; one made for another driver than the one in use
is not saved. While any driver has own settings, a map setting from an
earlier Maps on cluster is not saved either: update the app. Settings
saved by earlier versions stay as they are.

## 0.14.15

The map service runs in the head unit's slice for standard services, level
with the HMI.

## 0.14.14

Android Auto: Patch, Remove patch, Zoom and the turn card take effect at
the next head-unit start (**Restart head unit**), so Android Auto's
touchscreen and iDrive controller keep working after them. Several can be
changed before that restart; changing one back to what already runs leaves
nothing waiting.

## 0.14.13

The patch and recovery services run in the head unit's slice for standard
services, and the journal keeper in its slice for background work, so none
of them takes CPU time ahead of the HMI.

## 0.14.12

The tests build with the cluster renderer's iDrive 7 log-level handling
left out, as the map feed test does not use it. Nothing changes on the car.

## 0.14.11

The map's frames go to the cluster renderer through shared memory where
the renderer takes them, which takes less CPU for each frame. The receive
and decode threads wait without waking while no stream comes.

## 0.14.10

The tests run at once: `make test` takes about a minute and a half instead
of about 18, with the same checks. Nothing changes on the car.

## 0.14.9

Building from source retries a failed package download and shows its
error.

## 0.14.8

The tests remove their temporary files and stop the processes they start
however a run ends, also when it fails or is interrupted.

## 0.14.7

CarPlay's cluster map works on cars where removing or updating
another CarPlay safe-area tool left `Changed by another tool`; restart the
head unit after updating.

## 0.14.6

Uses about 10 MB less of the head unit's memory: the diagnostic DLT
capture now runs inside the patch service instead of a service of its own.
Boot recovery and the journal keeper stay separate.

## 0.14.5

A cluster theme app that draws with layers only can show the map inside its
theme, under its frame and readouts, with a cluster-render release after 0.8.1. The
map goes back to its own place when the theme hides, ends it or exits.
The map's layer says it is the hosted map, so the theme's frame stays over
it. A host whose place the map cannot be drawn in leaves the map in its
own place. Nothing else changes.

## 0.14.4

The rollback and Android Auto tests pass when run side by side or on a busy
machine, and the rollback test also checks this version as the release it
becomes.

## 0.14.3

The patch checks the places it edits, not the whole file: a carplay or
aapd of a known version whose file differs only elsewhere, as on another
firmware image, gets the cluster map like any other. Save logs shows which
part of such a file differs.
A patch you removed with Remove patch stays removed after a car software
update too, until you press Patch. A version whose patch fails its own
check is not tried again at each head-unit start.

## 0.14.2

Installing or updating turns the CarPlay and Android Auto map patches on
by itself for every car software version it can check, with no Patch press
and no more `Untested version`; a version new to your car is removed again
by itself if the head unit then fails to start. A patch you removed stays
removed.

## 0.14.1

The Wi-Fi band test waits for each sample to finish, so it passes on a
busy machine too.

## 0.14.0

Android Auto: the cluster map starts at every connection, also after you
leave the car and get back in, without a route planned.

## 0.13.0

Android Auto's cluster map patch is applied in aapd's memory each time it
starts, as CarPlay's is: `/usr/bin/aapd` and `/etc/aapd.conf` stay as they
ship. Updating from an earlier version puts the original files back and
keeps the map, your zoom and turn-card settings included.

## 0.12.1

The rollback tests treat 0.11.0 and later as releases that patch CarPlay in
memory.
A map shown inside another app's scene on the cluster appears as soon as
its picture is ready, including when that app shows it again while the map
is still.

## 0.12.0

While another app's content on the cluster asks for upload bandwidth
(cluster-render's `others_fps`), the map runs at the lower frame rate it
asks for and makes no more pictures than that, and goes back to its own
rate when that app hides its content or exits.

## 0.11.0

CarPlay's cluster map patch is applied in CarPlay's memory each time it
starts, and `/usr/bin/carplay` stays as it ships: no write of the system
partition to patch, remove or recover it. Updating from an earlier version
puts the original file back and keeps the map, with at most one head-unit
restart; where CarPlay already runs the earlier patch, none.

## 0.10.12

The diagnostic journal is kept in memory and written to storage only around
failures and at shutdown, which greatly reduces writes to the head unit's
storage.

