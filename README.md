# Internet Archive for Volumio

A Volumio music service plugin that streams live recordings from [Internet Archive](https://archive.org) collections.

Browse **collection → artist → year → show → recording → tracks**. Search is also supported.

## Features
- Any live-music collection (not just etree)
- Default collections: `aadamjacobs`, `pearljambootlegs`, `NYCTaper`, `taperssection`, `etree`
- Large collections (etree, taperssection) use an A–Z artist index
- Top Rated Phish Shows follows the live ranking order from Phish.net and links to matching Archive recordings
- Top 50 Grateful Dead Shows follows the supplied ranked list and links to matching Archive recordings
- First page includes On This Day, US regional browsing, and legendary-venue shortcuts
- Venue pages list artist shortcuts as well as show rows; Favorite Artists by Region filters the regional hierarchy to configured featured artists
- Optional home-state setting adds a Nearby Shows shortcut
- Show rows use concise date/location/source-count labels; taper and lineage details remain on recording rows
- Years and shows list newest first
- Artist names are merged case-insensitively (`Phish` / `phish`)
- Configurable featured artist shortcuts appear before collections on the first browse page
- FLAC is selected automatically when available, with MP3 and Ogg fallbacks
- In-memory caches for artist lists, recording metadata, and discovery searches

## Settings

Plugin settings:

| Setting | Default | Meaning |
|---|---|---|
| Collections | see above | Archive.org collection ids, comma- or newline-separated (case-sensitive) |
| Results Limit | 100 | Max shows listed for one artist/year |
| Artist Index Threshold | 4000 | Collections larger than this get an A–Z index instead of one artist list |
| Featured Artists | `taperssection \| Phish; etree \| King Gizzard & The Lizard Wizard; etree \| Grateful Dead; etree \| Goose; etree \| Billy Strings` | Enter `collection ID \| creator name` entries separated by semicolons. The collection must also be configured above. Leave blank to hide the shortcuts. |
| Home State | blank | Optional two-letter US state code (for example `WI`) that adds a Nearby Shows shortcut. |

On This Day searches every configured collection across available show years. Regional browsing groups US recordings by region, state, city, and venue based on Archive coverage metadata; locations absent from that metadata cannot be indexed. Legendary Venues searches the configured collections for Madison Square Garden, Red Rocks, Alpine Valley, Fillmore East, and Fox Theatre recordings. Discovery results are cached in memory for up to six hours.

Top Rated Phish Shows reads the ordered list from [Phish.net](https://phish.net/music/ratings), then displays only dates with recordings in the selected Phish collection (the featured Phish collection, or `taperssection`/`etree` when no Phish shortcut is configured). Its rankings and Archive matches are cached in memory for up to six hours.

Top 50 Grateful Dead Shows uses the supplied ranking and displays dates with recordings in the selected Grateful Dead collection (the featured Grateful Dead collection, or `etree`/`GratefulDead`/`taperssection` in that order). Rank, venue, score, and matching Archive recordings are shown; the list is cached in memory for up to six hours.

Favorite Artists by Region uses the artists configured under Featured Artists. It filters the regional state/city/venue hierarchy to recordings in each artist's configured collection. Venue pages also provide direct artist shortcuts while keeping the venue's full show list available.

Regional folders use Volumio's map-marker icons. Distinct state-map album art is not currently available through this plugin's local artwork path.

## Install

Copy this folder to the Volumio plugin directory (or zip it and install from the plugin manager):

```
/data/plugins/music_service/volumio-internetarchive/
```

`install.sh` installs `curl`, `jq`, and npm dependencies. Enable the plugin, then open **Internet Archive** in Browse.

Play from a **recording** (source) or a track — not from an artist/year/show folder.
