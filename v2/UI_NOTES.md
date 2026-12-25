# How dense map tools stay calm

Lessons used for the panel redesign (researched December 2026).

1. **One sheet, a few heights.** On phones the panel is a non-modal sheet over a live map, resting at set heights, with a grabber that can be dragged or tapped. [Apple sheets](https://developer.apple.com/design/human-interface-guidelines/sheets)
2. **Do not stack sheets, and never rely on dragging alone.** Give a visible button too. [NN/g bottom sheets](https://www.nngroup.com/articles/bottom-sheet/)
3. **Keep the map visible.** Google Maps moved search and directions into partial sheets so the map stays in view. [9to5Google](https://9to5google.com/2024/02/07/google-maps-directions-search-redesign/)
4. **Explanations go behind a tip, essentials stay on screen.** Tips must be short, work by keyboard, and open by tap on touch. Warnings never hide. [NN/g tooltips](https://nngroup.com/articles/tooltip-guidelines)
5. **Label icons.** A tooltip is the fallback for a bare icon, not a replacement for a name. (same source)
6. **Show only the stage you are in.** Citymapper splits a journey into steps, and uses line colour instead of words. [Critique](https://ixd.prattsi.org/2026/09/design-critique-citymapper/)
7. **Statistics live in info views.** Cities: Skylines II opens a panel plus a map overlay only when asked. [Guide](https://gameplay.tips/guides/cities-skylines-ii-info-views-guide.html)
8. **Traffic tools keep settings away from the map.** SUMO keeps a short toolbar; view settings and object parameters open on demand. [SUMO-GUI](https://sumo.dlr.de/docs/SUMO-GUI.html) Vissim shows attributes of the selected object in a Quick View. [Vissim](https://cgi.ptvgroup.com/vision-help/VISSIM_2022_ENG/Content/2_Programmbedienung/Programmoberflaeche.htm)
9. **Introduce features gradually.** [A/B Street](https://a-b-street.github.io/docs/software/abstreet.html)
10. **Glanceable while driving.** Few inputs, obvious feedback. [TomTom](https://docs.tomtom.com/tomtom-design-system/en/design-guidelines/design-for-driving-guidelines) Waze got calmer mainly by removing clutter from the map. [TechCrunch](https://techcrunch.com/2015/10/19/navigation-app-waze-gets-a-huge-redesign-now-less-cluttered-but-still-needs-improvement)

## Rules for this page

- Order: header, levels, one card for the selection, then detail.
- Two to four things first; the rest under "More".
- Explanations behind "i". Status, warnings, errors and numbers stay.
- Trip times show the trip's own time, then the real wait at the current speed.
