# Shutter order requirements: what was there, what was missing, what was added

Checked line by line against the client's "Verified Shutter Order Requirements" (4 pages, Sliding Shutter and Profile Shutter). Status before this change:

- **Done:** already in the OMS and matching the note.
- **Partly:** there, but different from the note.
- **Missing:** not in the OMS.

Everything marked Partly or Missing is now built. Where the note leaves a choice open, the default used is in [DECISIONS.md](DECISIONS.md) under "Shutter order form".

## 1. Sliding Shutter

| Requirement | Before | Now |
| --- | --- | --- |
| Order type: Sliding Shutter | Done (FTC, Synchro, Ghost, Telescopic sliding types) | Unchanged |
| No. of sliders | Partly: the field was called "No. of shutters" | Called "No. of sliders" on sliding items. It is the same quantity the workbook draws one panel per |
| Frame colour | Done | Unchanged |
| Handle | Done (position, type, colour) | Unchanged |
| Glass, "multiple opening to be chosen", insert material | Partly: one glass type per item | "Glass / insert" is the main material. Once a design is uploaded, each numbered section gets its own insert material |
| Lock Yes / No | Missing | Added |
| Upload measurement image | Missing | Added (picture, shrunk in the browser) |
| Upload design | Missing | Added |
| Shutter dimensions H × W | Done | Height now comes before width, as written |
| Toughened Yes / No | Missing | Added (also on profile shutters) |
| Measurement taken by | Missing | Added to the order details |
| Site visit date | Missing | Added to the order details |
| Divisions come from the design, not dividers | Partly: sliding items had a divider dropdown | The divider is hidden on sliding items. After the design is uploaded the form asks how many sections it has (1 to 12) and the insert material of each |
| Width 600 to 1200 mm | Missing | Checked. Outside it, a dialog asks to confirm the size |
| Height up to 2950/3000 | Missing | Checked against 2950 mm (the lower reading) with the same confirmation |
| Procurement told about outsourced FTC glass | Missing | FTC items start with "Glass to be procured" ticked. On save, the order's history and the Overview's Procurement card get "For Lake View project, FTC Sliding 3 glass (...) to be procured" |

## 2. Profile Shutter

| Requirement | Before | Now |
| --- | --- | --- |
| Vendor Name* | Done | Unchanged |
| Vendor ID* | Partly: only inside the vendor dropdown | Shown under the vendor once chosen |
| C.Name* | Partly: optional | Customer name is required |
| Order ID* | Done: made on save (VW-YYMM-0001) | Shown in the form (filled in when editing) |
| P.M. Name* | Partly: optional | Required |
| P.M. Number | Done | Unchanged (optional) |
| Order Type* | Done | Unchanged |
| Profile Type | Partly: called "Frame type" | Called "Profile type" on profile shutters |
| Profile colour | Partly: called "Frame colour" | Called "Profile colour" |
| Handle | Done | Unchanged |
| Glass | Done | Unchanged |
| Hinge hole 2 to 6 | Partly: 2 to 5 | 2 to 6, and the drawing places up to 6 |
| Divider | Done | Unchanged |
| Toughened Yes / No | Missing | Added |
| Handle Position | Done | Unchanged |
| Hinge Position | Missing: hinges were always drawn across from the handle | Added (Left, Right, Top, Bottom). Starts across from the handle, can't be on the handle's side, and the DWG and live view follow it |
| Shutter dimensions H × W | Done | Unchanged |
| Profile hinge Required Yes / No | Missing | Added, shown only for 20 mm, 20 mm CNC, air hinge and pin hinge profiles |
| Urgent Flag | Done (added on 8 Dec) | Unchanged |
| Glass: tinted, frosted, mirror, clear | Done | Unchanged |
| Frosted/etched design, Digital Print, Any Pattern glass | Partly: Digital Print only | "Etched Design" and "Pattern Glass" added to the glass list |
| Upload image for design glass | Missing | A "Glass design picture" upload appears for etched, digital print and pattern glass |
| Stock glass 8 × 4 / 8 × 6 ft, dialog above 8 ft | Missing | Glass taller than 2438 mm (8 ft) opens a "Push to procurement" dialog |
| More than 2 hinges: from top or bottom, and the measurement | Missing | Asked whenever hinge holes are 3 or more (required) |
| Same questions when there is a divider | Missing | Asked whenever there is a divider (required) |
| Width up to 600 mm | Missing | Checked, with the confirmation dialog |
| Height up to 2950/3000 | Missing | Checked against 2950 mm, with the confirmation dialog |

## Two terms the note couldn't read, answered from the client's own files

- **"FTC"** is an order type in the client's DWG workbook: "FTC Sliding". "In this FTC most of the glass are outsourced" is read as: FTC Sliding glass is usually bought in.
- **"Air/Fin hinges"** matches the client's stock list, which has "Air hinge", "Pin hinge", "25mm air hinge profile" and "21mm pin hinge profile". "Fin" is read as "Pin".

## Where the new information shows

- **Order page:** every new field per item, the uploaded pictures, and a "Glass to be procured" banner with a "Glass procured" button.
- **DWG and job card:** the new fields under each drawing, "Measured by" and "Site visit" in the header, and the design and glass pictures.
- **WhatsApp message:** the new fields. The share page draws the chosen hinge side. Pictures are not on the share page, because they need a sign-in.
- **Overview, Procurement card:** "Glass to be procured", oldest first, until someone marks it procured. If the glass needed changes later, it shows again.

## Still to confirm with the client

1. Maximum height: 2950 or 3000 mm, for sliding and for profile shutters? (2950 used.) On 17 Dec the client confirmed profile shutters are at most 600 mm wide, but wrote the height again as "2950X3000". Still to ask: does it mean 2950 mm usable from a 3000 mm profile bar, a hard stop at 3000 mm, or something else?
2. Are all sizes in mm, and only the stock glass in feet? (Assumed yes.)
3. FTC = the "FTC Sliding" order type? Air/Fin = air and pin hinges?
4. What "multiple opening to be chosen" means, if it is more than the per-section insert material.
5. Sliding sections: is choosing the count and a material per section the right way, or should staff draw them on the design?
6. Should sections with different materials be priced separately? (They are priced at the main glass / insert now.)
7. Exact decorative glass names, and should the picture be required? (Optional now.)
8. Should "Push to procurement" also hold the order, or only tell Procurement? (It only tells Procurement now.)
9. Hinge choices 2 to 6, correct?
10. Over-size confirmation lets the order go ahead. Should it block instead?
11. Who is "Procurement"? There is no separate role yet: anyone with Orders edit marks glass procured.
