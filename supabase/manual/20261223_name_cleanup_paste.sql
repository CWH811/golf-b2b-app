-- GCore catalog-name cleanup apply script (generated 2026-12-23). REVIEW BEFORE RUNNING.
-- Name-only updates. No price/visibility/category changes.
-- Each UPDATE is guarded by the exact old name, so re-running is a no-op for applied rows.
-- Expected rows updated on first run: 574 (tier1=314, tier2=260).
-- Rollback: update products p set name = b.name from products_backup_20261223_name_cleanup b where b.sku = p.sku;
begin;

-- Backup (fails if table already exists - rename/drop the old backup first if re-running setup):
create table products_backup_20261223_name_cleanup as select * from products;
alter table products_backup_20261223_name_cleanup enable row level security;

update products set name = '8 in. Hole Cutter - 8 in. (20 cm) Adapter Only (Blade, Piston and Hardware)' where sku = '1012' and name = '8 In. Hole Cutter - 8 in. (20 cm) Adapter Only (Blade, Piston and Hardware)'; -- tier1
update products set name = 'Core Buster Drag Mat II (5 panel x 3 panel)' where sku = '1080' and name = 'Core Buster Drag Mat Ii (5 panel x 3 panel)'; -- tier1
update products set name = 'AccuFix Repair Kit - Includes 4 replacement teeth' where sku = '1092-99' and name = 'AccuFix Repair Kit - Includes 4 replacement teeth,'; -- tier1
update products set name = 'Green Edger - 3 Pack of Replacement Blades' where sku = '13261' and name = 'Green Edger - 3 Pack of R eplacement Blades'; -- tier1
update products set name = 'Ball Washer Repair Kit - Complete Kit' where sku = '200-10' and name = 'Ball Washer Repair Kit - Complet e Kit'; -- tier1
update products set name = 'Ground Zero II' where sku = '525540' and name = 'Ground Zero Ii'; -- tier1
update products set name = 'Trash Bag Frame - Brown' where sku = '625572' and name = 'Trash Bag Frame - Bro wn'; -- tier1
update products set name = 'Plastic Liner (Not shown) - Brown' where sku = '625573' and name = 'Plastic Liner (Not shown) - Bro wn'; -- tier1
update products set name = 'Square Club Washer - Black Panel/Brown Trim' where sku = '692283' and name = 'Square Club Washer - Black Panel/Br own Trim'; -- tier1
update products set name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Bright Yellow' where sku = '701-089' and name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 In. (3 Cm) - Bright Yellow'; -- tier1
update products set name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Bright White' where sku = '702-089' and name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 In. (3 Cm) - Bright White'; -- tier1
update products set name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - One Black Stripe (As shown) ($70.50 ea.)' where sku = '703-089' and name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 In. (3 Cm) - One Black Stripe (As shown) ($70.50 ea.)'; -- tier1
update products set name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - One Custom Stripe (Minimum quantity of 18)' where sku = '703-99' and name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 In. (3 Cm) - One Custom Stripe (Minimum quantity of 18)'; -- tier1
update products set name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Two Black Stripes (As shown) ($73.50 ea.)' where sku = '704-089' and name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 In. (3 Cm) - Two Black Stripes (As shown) ($73.50 ea.)'; -- tier1
update products set name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Two Custom Stripes (Minimum quantity of 18)' where sku = '704-99' and name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 In. (3 Cm) - Two Custom Stripes (Minimum quantity of 18)'; -- tier1
update products set name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Three Black Stripes (As shown) ($74.50 ea.)' where sku = '705-089' and name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 In. (3 Cm) - Three Black Stripes (As shown) ($74.50 ea.)'; -- tier1
update products set name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Three Custom Stripes (Minimum quantity of 18)' where sku = '705-99' and name = 'Aluminum/Fiberglass Tournament Flagsticks — 1 In. (3 Cm) - Three Custom Stripes (Minimum quantity of 18)'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright White' where sku = '706-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - Bright White'; -- tier1
update products set name = 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright White' where sku = '706-079-1' and name = 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - Bright White'; -- tier1
update products set name = 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright White' where sku = '706-079-2' and name = 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - Bright White'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright Yellow' where sku = '707-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - Bright Yellow'; -- tier1
update products set name = 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright Yellow' where sku = '707-079-1' and name = 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - Bright Yellow'; -- tier1
update products set name = 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright Yellow' where sku = '707-079-2' and name = 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - Bright Yellow'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Black & White' where sku = '708-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - British Stripe Black & White'; -- tier1
update products set name = 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Black & White Pin ($109.50 ea.)' where sku = '708-079-1' and name = 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - British Stripe Black & White Pin ($109.50 ea.)'; -- tier1
update products set name = 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Black & White ($86.50 ea.)' where sku = '708-079-2' and name = 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - British Stripe Black & White ($86.50 ea.)'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright Yellow with 30 in. (76 cm) Black Bottom' where sku = '709-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - Bright Yellow with 30 in. (76 cm) Black Bottom'; -- tier1
update products set name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Pink' where sku = '710-99-2' and name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 In. (1 Cm) - Pink'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright White with 30 in. (76 cm) Black Bottom' where sku = '711-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - Bright White with 30 in. (76 cm) Black Bottom'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Red & White' where sku = '712-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - British Stripe Red & White'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Green & White' where sku = '713-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - British Stripe Green & White'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Black & Yellow' where sku = '714-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - British Stripe Black & Yellow'; -- tier1
update products set name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Blue & White' where sku = '716-079' and name = 'Tapered Fiberglass Tournament Flagsticks — 3/4 In. (2 Cm) - British Stripe Blue & White'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 3 Stripe Red & White ($23.25 ea.)' where sku = '720-059' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - 3 Stripe Red & White ($23.25 ea.)'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 3 Stripe Red & White' where sku = '720-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - 3 Stripe Red & White'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm)' where sku = '720-10' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm)'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Red & White' where sku = '725-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - 2 Stripe Red & White'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Blue & White' where sku = '727-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - 2 Stripe Blue & White'; -- tier1
update products set name = 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White' where sku = '730-059' and name = 'Solid Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright White'; -- tier1
update products set name = 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White' where sku = '730-0759' and name = 'Solid Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright White'; -- tier1
update products set name = 'Prism Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White' where sku = '730-0759-1' and name = 'Prism Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright White'; -- tier1
update products set name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White' where sku = '730-0759-2' and name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright White'; -- tier1
update products set name = 'New Skinny Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White ($34.00 ea.)' where sku = '730-0759-3' and name = 'N E W Skinny Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright White ($34.00 ea.)'; -- tier1
update products set name = 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White' where sku = '730-10' and name = 'Solid Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright White'; -- tier1
update products set name = 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White' where sku = '730-12' and name = 'Solid Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright White'; -- tier1
update products set name = 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow' where sku = '740-059' and name = 'Solid Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow'; -- tier1
update products set name = 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow' where sku = '740-0759' and name = 'Solid Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow'; -- tier1
update products set name = 'Prism Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow' where sku = '740-0759-1' and name = 'Prism Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow'; -- tier1
update products set name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow' where sku = '740-0759-2' and name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow'; -- tier1
update products set name = 'New Skinny Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow ($34.00 ea.)' where sku = '740-0759-3' and name = 'N E W Skinny Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow ($34.00 ea.)'; -- tier1
update products set name = 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow' where sku = '740-10' and name = 'Solid Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow'; -- tier1
update products set name = 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow' where sku = '740-12' and name = 'Solid Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow with 30 in. (76 cm) Black Bottom' where sku = '745-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow with 30 in. (76 cm) Black Bottom'; -- tier1
update products set name = 'Prism Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow with 30 in. (76 cm) Black Bottom ($81.00 ea.)' where sku = '745-0759-1' and name = 'Prism Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow with 30 in. (76 cm) Black Bottom ($81.00 ea.)'; -- tier1
update products set name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow with 30 in. (76 cm) Black Bottom ($50.00 ea.)' where sku = '745-0759-2' and name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright Yellow with 30 in. (76 cm) Black Bottom ($50.00 ea.)'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) ea.' where sku = '745-10' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) ea.'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Black & Yellow' where sku = '747-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - 2 Stripe Black & Yellow'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 3 Stripe Black & White' where sku = '750-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - 3 Stripe Black & White'; -- tier1
update products set name = 'Prism Fiberglass Flagsticks — 1/2 in. (1 cm) - Three Stripe Black & White ($82.25 ea.)' where sku = '750-0759-1' and name = 'Prism Fiberglass Flagsticks — 1/2 In. (1 Cm) - Three Stripe Black & White ($82.25 ea.)'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm)' where sku = '750-10' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm)'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Black & White' where sku = '752-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - 2 Stripe Black & White'; -- tier1
update products set name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Two Stripe Black & White ($51.25 ea.)' where sku = '752-0759-2' and name = 'Vinyl-Covered Fiberglass Flagsticks — 1/2 In. (1 Cm) - Two Stripe Black & White ($51.25 ea.)'; -- tier1
update products set name = 'New Skinny Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Black & White ($38.25 ea.)' where sku = '752-0759-3' and name = 'N E W Skinny Fiberglass Flagsticks — 1/2 In. (1 Cm) - 2 Stripe Black & White ($38.25 ea.)'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White with 30 in. (76 cm) Black Bottom' where sku = '754-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - Bright White with 30 in. (76 cm) Black Bottom'; -- tier1
update products set name = 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 3 Stripe Green & White' where sku = '755-0759' and name = 'Striped Regulation Fiberglass Flagsticks — 1/2 In. (1 Cm) - 3 Stripe Green & White'; -- tier1
update products set name = 'Numbered Flags — 200 Denier - Tube-Style 10–18' where sku = '8334' and name = 'Numbered Flags — 200 Denier - Tube-S tyle 10–18'; -- tier1
update products set name = 'Solid Sewn Checkered - Yellow & White' where sku = '8623' and name = 'Solid Sewn Checkered - Yellow & W hite'; -- tier1
update products set name = 'Tournament Wooden Practice Green Markers - Wood Practice Green Marker (Combine with any Jr. Flag from page 35)' where sku = '9120' and name = 'T Ournament Wooden Practice Green Markers - Wood Practice Green Marker (Combine with any Jr. Flag from page 35)'; -- tier1
update products set name = 'Tournament Wooden Practice Green Markers - Cupless Wood Practice Green Marker (Combine with any Jr. Flag from page 35)' where sku = '9120-2' and name = 'T Ournament Wooden Practice Green Markers - Cupless Wood Practice Green Marker (Combine with any Jr. Flag from page 35)'; -- tier1
update products set name = 'New Jr. Wooden Flagstick' where sku = '9122' and name = 'N E W Jr. Wooden Flagstick'; -- tier1
update products set name = 'Tournament Wooden Practice Green Markers - Custom Laser Engraved Wooden Knob Practice Green Marker (Minimum quantity of 9)' where sku = '9124' and name = 'T Ournament Wooden Practice Green Markers - Custom Laser Engraved Wooden Knob Practice Green Marker (Minimum quantity of 9)'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01420' and name = 'Premier TM Ball Washer With Decal (Single Ball)'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01422' and name = 'Premier TM Ball Washer With Decal (Single Ball)'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01424' and name = 'Premier TM Ball Washer With Decal (Single Ball)'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01440' and name = 'Premier TM Ball Washer With Decal (Single Ball) - See page 20'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01442' and name = 'Premier TM Ball Washer With Decal (Single Ball) - See page 20'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01444' and name = 'Premier TM Ball Washer With Decal (Single Ball) - See page 20'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01460' and name = 'Premier TM Ball Washer With Decal (Single Ball)'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01462' and name = 'Premier TM Ball Washer With Decal (Single Ball)'; -- tier1
update products set name = 'Premier™ Ball Washer With Decal (Single Ball)' where sku = '01464' and name = 'Premier TM Ball Washer With Decal (Single Ball)'; -- tier1
update products set name = 'Medalist™ Ball Washer (Single Ball) - Red' where sku = '01525' and name = 'Medalist TM Ball Washer (Single Ball) - Red'; -- tier1
update products set name = 'Medalist™ Ball Washer (Single Ball) - Green' where sku = '01550' and name = 'Medalist TM Ball Washer (Single Ball) - Green'; -- tier1
update products set name = 'Medalist™ Ball Washer (Single Ball) - Black' where sku = '01570' and name = 'Medalist TM Ball Washer (Single Ball) - Black'; -- tier1
update products set name = 'Medalist™ Ball Washer (Single Ball)' where sku = '01599' and name = 'Medalist TM Ball Washer (Single Ball)'; -- tier1
update products set name = 'Chix® Washable Tee Towels Value Towel' where sku = '04970' and name = 'Chix ® Washable Tee Towels Value Towel'; -- tier1
update products set name = 'Placement Flags' where sku = '05371' and name = 'Placement Flags - -'; -- tier1
update products set name = 'Green Line™ Fairway Sign - Ground Under Repair' where sku = '08106' and name = 'Green Line TM Fairway Sign - Ground Under Repair'; -- tier1
update products set name = 'Green Line™ Plastic Sign' where sku = '08798' and name = 'Green Line TM Plastic Sign'; -- tier1
update products set name = 'Fairway Sign' where sku = '09158' and name = 'Fairway Sign - -'; -- tier1
update products set name = 'PVC Distance Markers' where sku = '09310' and name = 'Pvc Distance Markers - -'; -- tier1
update products set name = 'PVC Distance Markers' where sku = '09320' and name = 'Pvc Distance Markers - -'; -- tier1
update products set name = 'PVC Distance Markers' where sku = '09330' and name = 'Pvc Distance Markers - -'; -- tier1
update products set name = 'PVC Distance Markers' where sku = '09340' and name = 'Pvc Distance Markers'; -- tier1
update products set name = 'PVC Distance Markers' where sku = '09350' and name = 'Pvc Distance Markers - -'; -- tier1
update products set name = 'Range Mate Club Washer' where sku = '09610' and name = 'Range Mate Club Washer - -'; -- tier1
update products set name = 'Green Line™ Arrow Sign' where sku = '10202' and name = 'Green Line TM Arrow Sign'; -- tier1
update products set name = 'Green Line™ Arrow Sign' where sku = '10204' and name = 'Green Line TM Arrow Sign'; -- tier1
update products set name = 'Green Line™ Arrow Sign' where sku = '10299' and name = 'Green Line TM Arrow Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10341' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10342' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10343' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10344' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10345' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10346' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10347' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10348' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Green Line™ Information Sign' where sku = '10349' and name = 'Green Line TM Information Sign'; -- tier1
update products set name = 'Rake Placement Decals' where sku = '11025' and name = 'Rake Placement Decals - –'; -- tier1
update products set name = 'Rake Placement Decals' where sku = '11050' and name = 'Rake Placement Decals - –'; -- tier1
update products set name = 'Duo-Rake' where sku = '11500' and name = 'Duo-Rake - –'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '11700' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '11720' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour Pro™' where sku = '11730' and name = 'Tour Pro Tm - -'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '11750' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '11760' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '11770' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour Pro™' where sku = '11780' and name = 'Tour Pro Tm - -'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '11790' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour Smooth™ II - Green' where sku = '11800' and name = 'Tour Smooth TM Ii - Green'; -- tier1
update products set name = 'Tour Pro™' where sku = '11820' and name = 'Tour Pro Tm'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '11830' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour Smooth™ II - Green' where sku = '11850' and name = 'Tour Smooth TM Ii - Green'; -- tier1
update products set name = 'Tour Smooth™ II - Green' where sku = '11860' and name = 'Tour Smooth TM Ii - Green'; -- tier1
update products set name = 'The Chief Bunker Rake' where sku = '11920' and name = 'The Chief Bunker Rake - –'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '12210' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour Pro™ - Green' where sku = '12220' and name = 'Tour Pro Tm - Green'; -- tier1
update products set name = 'Tour-Lite™ Rakes - Yellow' where sku = '12350' and name = 'Tour-Lite TM Rakes - Yellow'; -- tier1
update products set name = 'Tour-Lite™ Rakes - Green' where sku = '12375' and name = 'Tour-Lite TM Rakes - Green'; -- tier1
update products set name = 'Litter Mate™ - Red' where sku = '12843' and name = 'Litter Mate Tm - Red'; -- tier1
update products set name = 'Litter Mate™ - Red' where sku = '12844' and name = 'Litter Mate Tm - Red'; -- tier1
update products set name = 'Litter Mate™' where sku = '12845' and name = 'Litter Mate Tm'; -- tier1
update products set name = 'Litter Mate™' where sku = '12847' and name = 'Litter Mate Tm'; -- tier1
update products set name = 'Litter Mate™ - Green' where sku = '12863' and name = 'Litter Mate Tm - Green'; -- tier1
update products set name = 'Litter Mate™ - Green' where sku = '12864' and name = 'Litter Mate Tm - Green'; -- tier1
update products set name = 'Litter Mate™' where sku = '12865' and name = 'Litter Mate Tm'; -- tier1
update products set name = 'Litter Mate™' where sku = '12867' and name = 'Litter Mate Tm'; -- tier1
update products set name = 'Litter Mate™ - Black' where sku = '12893' and name = 'Litter Mate Tm - Black'; -- tier1
update products set name = 'Litter Mate™ - Black' where sku = '12894' and name = 'Litter Mate Tm - Black'; -- tier1
update products set name = 'Litter Mate™' where sku = '12895' and name = 'Litter Mate Tm'; -- tier1
update products set name = 'Litter Mate™' where sku = '12897' and name = 'Litter Mate Tm'; -- tier1
update products set name = 'Litter Mate™' where sku = '12983' and name = 'Litter Mate Tm - -'; -- tier1
update products set name = 'Litter Mate™' where sku = '12984' and name = 'Litter Mate Tm - -'; -- tier1
update products set name = 'Litter Mate™' where sku = '12986' and name = 'Litter Mate Tm - -'; -- tier1
update products set name = 'Litter Mate™ - x 1' where sku = '12987' and name = 'Litter Mate Tm - x 1'; -- tier1
update products set name = 'Litter Mate™' where sku = '12988' and name = 'Litter Mate Tm - -'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13025' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13040' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™' where sku = '13043' and name = 'Stainless Steel Litter Caddie Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13050' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™' where sku = '13053' and name = 'Stainless Steel Litter Caddie Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13075' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™' where sku = '13078' and name = 'Stainless Steel Litter Caddie Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13080' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™' where sku = '13083' and name = 'Stainless Steel Litter Caddie Tm'; -- tier1
update products set name = 'Caddie Covers™ - Black' where sku = '13090' and name = 'Caddie Covers Tm - Black'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13095' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™' where sku = '13098' and name = 'Stainless Steel Litter Caddie Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13142' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13152' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13177' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Caddie Covers™' where sku = '13190' and name = 'Caddie Covers Tm'; -- tier1
update products set name = 'Caddie Covers™' where sku = '13191' and name = 'Caddie Covers Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13197' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™' where sku = '13199' and name = 'Stainless Steel Litter Caddie Tm'; -- tier1
update products set name = 'Tapered Litter Caddie™' where sku = '13800' and name = 'Tapered Litter Caddie Tm'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™ - Red' where sku = '13950' and name = 'Stainless Steel Litter Caddie Tm - Red'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™ - Red' where sku = '13953' and name = 'Stainless Steel Litter Caddie Tm - Red'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™ - Green' where sku = '13975' and name = 'Stainless Steel Litter Caddie Tm - Green'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™ - Green' where sku = '13978' and name = 'Stainless Steel Litter Caddie Tm - Green'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™ - Black' where sku = '13995' and name = 'Stainless Steel Litter Caddie Tm - Black'; -- tier1
update products set name = 'Stainless Steel Litter Caddie™ - Black' where sku = '13998' and name = 'Stainless Steel Litter Caddie Tm - Black'; -- tier1
update products set name = 'Deluxe Scrusher® & Scrusher®' where sku = '14000' and name = 'Deluxe Scrusher ® & Scrusher ®'; -- tier1
update products set name = 'Deluxe Scrusher® & Scrusher®' where sku = '14100' and name = 'Deluxe Scrusher ® & Scrusher ®'; -- tier1
update products set name = 'Deluxe Scrusher® & Scrusher®' where sku = '14102' and name = 'Deluxe Scrusher ® & Scrusher ®'; -- tier1
update products set name = 'Deluxe Scrusher® & Scrusher®' where sku = '14103' and name = 'Deluxe Scrusher ® & Scrusher ®'; -- tier1
update products set name = 'Deluxe Scrusher® & Scrusher® - Asphalt Mounting Stake' where sku = '14106' and name = 'Deluxe Scrusher ® & Scrusher ® - Asphalt Mounting Stake'; -- tier1
update products set name = 'Deluxe Scrusher® & Scrusher® - Turf Mounting Stake' where sku = '14124' and name = 'Deluxe Scrusher ® & Scrusher ® - Turf Mounting Stake'; -- tier1
update products set name = 'PVC Penalty Markers - Removable - White' where sku = '16101' and name = 'Pvc Penalty Markers - Removable - White'; -- tier1
update products set name = 'PVC Penalty Markers - Removable - Yellow' where sku = '16126' and name = 'Pvc Penalty Markers - Removable - Yellow'; -- tier1
update products set name = 'PVC Penalty Markers - Removable - Red' where sku = '16151' and name = 'Pvc Penalty Markers - Removable - Red'; -- tier1
update products set name = 'Driving Tool PVC Ground Anchors' where sku = '16158' and name = 'Driving Tool Pvc Ground Anchors'; -- tier1
update products set name = 'PVC Penalty Markers - Removable - White' where sku = '16200' and name = 'Pvc Penalty Markers - Removable - White'; -- tier1
update products set name = 'PVC Penalty Markers - Removable - Yellow' where sku = '16225' and name = 'Pvc Penalty Markers - Removable - Yellow'; -- tier1
update products set name = 'PVC Penalty Markers - Removable - Red' where sku = '16250' and name = 'Pvc Penalty Markers - Removable - Red'; -- tier1
update products set name = 'Premium Green Line™ Penalty Stakes' where sku = '17018' and name = 'Premium Green Line TM Penalty Stakes'; -- tier1
update products set name = 'Premium Green Line™ Penalty Stakes - White' where sku = '17024' and name = 'Premium Green Line TM Penalty Stakes - White'; -- tier1
update products set name = 'Premium Green Line™ Penalty Stakes' where sku = '17118' and name = 'Premium Green Line TM Penalty Stakes'; -- tier1
update products set name = 'Premium Green Line™ Penalty Stakes - Yellow' where sku = '17124' and name = 'Premium Green Line TM Penalty Stakes - Yellow'; -- tier1
update products set name = 'Premium Green Line™ Penalty Stakes' where sku = '17218' and name = 'Premium Green Line TM Penalty Stakes'; -- tier1
update products set name = 'Premium Green Line™ Penalty Stakes - Red' where sku = '17224' and name = 'Premium Green Line TM Penalty Stakes - Red'; -- tier1
update products set name = 'Premium Green Line™ Penalty Stakes' where sku = '17318' and name = 'Premium Green Line TM Penalty Stakes'; -- tier1
update products set name = 'Premium Green Line™ Penalty Stakes - Blue' where sku = '17324' and name = 'Premium Green Line TM Penalty Stakes - Blue'; -- tier1
update products set name = 'E-Zee™ White Hole Whitener System' where sku = '18010' and name = 'E-Zee TM White Hole Whitener System'; -- tier1
update products set name = 'St2000 Smart-Fit™ Cups' where sku = '18222' and name = 'St2000 Smart-Fit TM Cups'; -- tier1
update products set name = 'St2000 Smart-Fit™ Cups' where sku = '18333' and name = 'St2000 Smart-Fit TM Cups'; -- tier1
update products set name = 'St2000 Smart-Fit™ Cups' where sku = '18333P' and name = 'St2000 Smart-Fit TM Cups'; -- tier1
update products set name = 'Smart-Fit™ 360 Ferrule' where sku = '18338' and name = 'Smart-Fit TM 360 Ferrule'; -- tier1
update products set name = 'St2000 Smart-Fit™ Cups - Hybrid ST2000 Cup' where sku = '18444' and name = 'St2000 Smart-Fit TM Cups - Hybrid ST2000 Cup'; -- tier1
update products set name = 'Special Event Cup' where sku = '18600P' and name = 'Special Event Cup - -'; -- tier1
update products set name = 'Seed & Soil Bottle' where sku = '18802' and name = 'Seed & Soil Bottle - -'; -- tier1
update products set name = 'Recycled Ice Igloo® Water Cooler Chest Container - Black' where sku = '200360BK' and name = 'Recycled Ice Igloo ® Water Cooler Chest Container - Black'; -- tier1
update products set name = 'Recycled Ice Igloo® Water Cooler Chest Container - Brown' where sku = '200360BR' and name = 'Recycled Ice Igloo ® Water Cooler Chest Container - Brown'; -- tier1
update products set name = 'Recycled Ice Igloo® Water Cooler Chest Container - Green' where sku = '200360GN' and name = 'Recycled Ice Igloo ® Water Cooler Chest Container - Green'; -- tier1
update products set name = 'Marker' where sku = '20532' and name = 'Marker - -'; -- tier1
update products set name = 'Marker' where sku = '20533' and name = 'Marker - -'; -- tier1
update products set name = 'Marker' where sku = '20534' and name = 'Marker - -'; -- tier1
update products set name = 'Marker' where sku = '20535' and name = 'Marker - -'; -- tier1
update products set name = 'Marker' where sku = '20536' and name = 'Marker - -'; -- tier1
update products set name = 'Marker' where sku = '20537' and name = 'Marker - -'; -- tier1
update products set name = 'Smart-Fit™ 360 Ferrule - Art Charge' where sku = '21200' and name = 'Smart-Fit TM 360 Ferrule - Art Charge'; -- tier1
update products set name = 'Smart-Fit™ 360 Ferrule - Art Charge' where sku = '21300' and name = 'Smart-Fit TM 360 Ferrule - Art Charge'; -- tier1
update products set name = 'Litter Mate™' where sku = '21802' and name = 'Litter Mate Tm'; -- tier1
update products set name = 'Sewn Checkered Flag' where sku = '22570T' and name = 'Sewn Checkered Flag - -'; -- tier1
update products set name = 'Sewn Checkered Flag' where sku = '22590T' and name = 'Sewn Checkered Flag - -'; -- tier1
update products set name = 'Sewn Checkered Flag' where sku = '22690T' and name = 'Sewn Checkered Flag - -'; -- tier1
update products set name = 'Numbered Flag' where sku = '24101T' and name = 'Numbered Flag - -'; -- tier1
update products set name = 'Flagstick Caddie™' where sku = '25000' and name = 'Flagstick Caddie Tm'; -- tier1
update products set name = 'Flagstick Caddie™' where sku = '25001' and name = 'Flagstick Caddie Tm'; -- tier1
update products set name = 'Flagstick Caddie™' where sku = '25002' and name = 'Flagstick Caddie Tm'; -- tier1
update products set name = 'Flagstick Caddie™' where sku = '25100' and name = 'Flagstick Caddie Tm'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26100' and name = 'Royaline TM Flagstick'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26102' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26103' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26104' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26105' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26106' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26107' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26108' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26110' and name = 'Royaline TM Flagstick'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26111' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26112' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26114' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26115' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26120' and name = 'Royaline TM Flagstick'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26121' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26130' and name = 'Royaline TM Flagstick'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26133' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26134' and name = 'Royaline TM Flagstick - –'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26140' and name = 'Royaline TM Flagstick'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26141' and name = 'Royaline TM Flagstick'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26150' and name = 'Royaline TM Flagstick'; -- tier1
update products set name = 'Royaline™ Flagstick' where sku = '26151' and name = 'Royaline TM Flagstick'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26301' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26302' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26303' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26304' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26305' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26306' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26311' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26314' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Wood Grain Bunker Rake Handle' where sku = '26316' and name = 'Wood Grain Bunker Rake Handle - -'; -- tier1
update products set name = 'Wood Grain Bunker Rake Handle' where sku = '26317' and name = 'Wood Grain Bunker Rake Handle - -'; -- tier1
update products set name = 'Wood Grain Bunker Rake Handle' where sku = '26319' and name = 'Wood Grain Bunker Rake Handle - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26400' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Tournament Flagstick' where sku = '26407' and name = 'Tournament Flagstick - -'; -- tier1
update products set name = 'Smart-Fit™ 360 Ferrule' where sku = '26515' and name = 'Smart-Fit TM 360 Ferrule'; -- tier1
update products set name = 'Easymark™ System' where sku = '26755' and name = 'Easymark TM System'; -- tier1
update products set name = 'Royaline™ Flagstick - White/Red Stripe' where sku = '26915' and name = 'Royaline TM Flagstick - White/Red Stripe'; -- tier1
update products set name = 'Royaline™ Flagstick - White' where sku = '26995' and name = 'Royaline TM Flagstick - White'; -- tier1
update products set name = 'Turf Doctor™ Greenskeeper Ball Mark Repair Tool' where sku = '27200' and name = 'Turf Doctor TM Greenskeeper Ball Mark Repair Tool'; -- tier1
update products set name = 'Magnum™ Spike Roller' where sku = '27400' and name = 'Magnum TM Spike Roller'; -- tier1
update products set name = 'Magnum™ Spike Roller' where sku = '27410' and name = 'Magnum TM Spike Roller'; -- tier1
update products set name = 'Magnum™ Spike Roller' where sku = '27420' and name = 'Magnum TM Spike Roller'; -- tier1
update products set name = 'Magnum™ Spike Roller' where sku = '27430' and name = 'Magnum TM Spike Roller'; -- tier1
update products set name = 'Magnum™ Spike Roller' where sku = '27440' and name = 'Magnum TM Spike Roller'; -- tier1
update products set name = 'Magnum™ Spike Roller' where sku = '27500' and name = 'Magnum TM Spike Roller'; -- tier1
update products set name = '8" (20.3 cm) Pro II Hole Cutter & Repair Tool' where sku = '29330' and name = '8" (20.3 Cm) Pro Ii Hole Cutter & Repair Tool'; -- tier1
update products set name = '8" (20.3 cm) Pro II Hole Cutter & Repair Tool' where sku = '29335' and name = '8" (20.3 Cm) Pro Ii Hole Cutter & Repair Tool'; -- tier1
update products set name = '2" (5 cm) Turf Levelawn™ Pro Plugger - Turf Plugger' where sku = '29475' and name = '2" (5 Cm) Turf Levelawn TM Pro Plugger - Turf Plugger'; -- tier1
update products set name = 'Green Line™ Tee Sign' where sku = '300600' and name = 'Green Line TM Tee Sign'; -- tier1
update products set name = 'Green Line™ Tee Sign' where sku = '300605' and name = 'Green Line TM Tee Sign'; -- tier1
update products set name = 'Green Line™ Tee Sign' where sku = '300650' and name = 'Green Line TM Tee Sign'; -- tier1
update products set name = 'Green Line™ Tee Sign' where sku = '300655' and name = 'Green Line TM Tee Sign'; -- tier1
update products set name = 'Green Line™ Tee Sign' where sku = '300700' and name = 'Green Line TM Tee Sign'; -- tier1
update products set name = 'Green Line™ Tee Sign - Green/White*' where sku = '300705' and name = 'Green Line TM Tee Sign - Green/White*'; -- tier1
update products set name = 'Green Line™ Tee Sign' where sku = '300750' and name = 'Green Line TM Tee Sign'; -- tier1
update products set name = 'Green Line™ Tee Sign - Black/White*' where sku = '300755' and name = 'Green Line TM Tee Sign - Black/White*'; -- tier1
update products set name = 'Green Line™ Post - Black' where sku = '300800BK' and name = 'Green Line TM Post - Black'; -- tier1
update products set name = 'Green Line™ Post' where sku = '300800GN' and name = 'Green Line TM Post'; -- tier1
update products set name = 'Eco-Step™ Rope And Chain Stakes - Green' where sku = '37750' and name = 'Eco-Step TM Rope And Chain Stakes - Green'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 1 - Red' where sku = '39125' and name = 'Tradition TM Tee Console Kit 1 - Red'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 1 - Green' where sku = '39150' and name = 'Tradition TM Tee Console Kit 1 - Green'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 1 - Black' where sku = '39170' and name = 'Tradition TM Tee Console Kit 1 - Black'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 1 - Red' where sku = '39225' and name = 'Tradition TM Tee Console Kit 1 - Red'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 1 - Green' where sku = '39250' and name = 'Tradition TM Tee Console Kit 1 - Green'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 1 - Black' where sku = '39270' and name = 'Tradition TM Tee Console Kit 1 - Black'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 2 - Red' where sku = '39325' and name = 'Tradition TM Tee Console Kit 2 - Red'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 2 - Green' where sku = '39350' and name = 'Tradition TM Tee Console Kit 2 - Green'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 2 - Black' where sku = '39370' and name = 'Tradition TM Tee Console Kit 2 - Black'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 2 - Red' where sku = '39425' and name = 'Tradition TM Tee Console Kit 2 - Red'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 2 - Green' where sku = '39450' and name = 'Tradition TM Tee Console Kit 2 - Green'; -- tier1
update products set name = 'Tradition™ Tee Console Kit 2 - Black' where sku = '39470' and name = 'Tradition TM Tee Console Kit 2 - Black'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint' where sku = '55100' and name = 'Rust-Oleum ® Striping Paint'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint - White' where sku = '55101' and name = 'Rust-Oleum ® Striping Paint - White'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint - Yellow' where sku = '55103' and name = 'Rust-Oleum ® Striping Paint - Yellow'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint' where sku = '55200' and name = 'Rust-Oleum ® Striping Paint'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint' where sku = '55201' and name = 'Rust-Oleum ® Striping Paint'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint' where sku = '55202' and name = 'Rust-Oleum ® Striping Paint'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint' where sku = '55203' and name = 'Rust-Oleum ® Striping Paint'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint - White' where sku = '55204' and name = 'Rust-Oleum ® Striping Paint - White'; -- tier1
update products set name = 'Rust-Oleum® Striping Paint - Yellow' where sku = '55205' and name = 'Rust-Oleum ® Striping Paint - Yellow'; -- tier1
update products set name = 'E-Zee™ White Hole Whitener System - Starter Kit' where sku = '55500' and name = 'E-Zee TM White Hole Whitener System - Starter Kit'; -- tier1
update products set name = 'E-Zee™ White Hole Whitener System - Case of Paint*' where sku = '55700' and name = 'E-Zee TM White Hole Whitener System - Case of Paint*'; -- tier1
update products set name = 'Structron Shovels' where sku = '71501' and name = 'Structron Shovels - -'; -- tier1
update products set name = 'Magnum™ Spike Roller - 8" (20 cm) Head' where sku = '71708' and name = 'Magnum TM Spike Roller - 8" (20 cm) Head'; -- tier1
update products set name = 'Magnum™ Spike Roller - 16" (41 cm) Head' where sku = '71716' and name = 'Magnum TM Spike Roller - 16" (41 cm) Head'; -- tier1
update products set name = 'Magnum™ Tool Rack - 6 12" (31 cm)' where sku = '74000' and name = 'Magnum TM Tool Rack - 6 12" (31 cm)'; -- tier1
update products set name = 'Magnum™ Tool Rack - 24" (61 cm)' where sku = '74100' and name = 'Magnum TM Tool Rack - 24" (61 cm)'; -- tier1
update products set name = '3M™ Respirator Disposable Cartridges Spray Suits - White Large' where sku = '75400' and name = '3M TM Respirator Disposable Cartridges Spray Suits - White Large'; -- tier1
update products set name = '3M™ Respirator Disposable Cartridges Spray Suits' where sku = '75450' and name = '3M TM Respirator Disposable Cartridges Spray Suits'; -- tier1
update products set name = 'Magnum™ Jr. Harvester™ Ball Picker' where sku = '85200' and name = 'Magnum TM Jr. Harvester TM Ball Picker'; -- tier1
update products set name = 'Magnum™ Senior Harvester Ball Picker' where sku = '85400' and name = 'Magnum TM Senior Harvester Ball Picker'; -- tier1
update products set name = 'In-Line Magnum™ Harvester Ball Picker' where sku = '85500' and name = 'In-Line Magnum TM Harvester Ball Picker'; -- tier1
update products set name = 'Green Line™ Arrow Sign' where sku = 'SG-10200' and name = 'Green Line TM Arrow Sign'; -- tier1
update products set name = 'Lever Action Hole Cutter - With Scalloped Blade, Inside Edge and Bubble Level' where sku = '1001-19' and name = 'Lever Action - With Scalloped Blade,'; -- tier2
update products set name = 'Lever Action Hole Cutter - With Scalloped Blade, Outside Edge and Bubble Level' where sku = '1001-29' and name = 'Lever Action - With Scalloped Blade,'; -- tier2
update products set name = 'Lever Action Hole Cutter - With Straight Blade, Inside Edge and Bubble Level' where sku = '1001-39' and name = 'Lever Action - With Straight Blade,'; -- tier2
update products set name = 'Lever Action Hole Cutter - With Straight Blade, Outside Edge and Bubble Level' where sku = '1001-49' and name = 'Lever Action - With Straight Blade,'; -- tier2
update products set name = 'Foot Extraction Hole Cutter - With Scalloped Blade, Inside Edge and Bubble Level' where sku = '1002-19' and name = 'Foot Extraction - W ith Scalloped Blade,'; -- tier2
update products set name = 'Foot Extraction Hole Cutter - With Scalloped Blade, Outside Edge and Bubble Level' where sku = '1002-29' and name = 'Foot Extraction - W ith Scalloped Blade,'; -- tier2
update products set name = 'Foot Extraction Hole Cutter - With Straight Blade, Inside Edge and Bubble Level' where sku = '1002-39' and name = 'Foot Extraction - W ith Straight Blade,'; -- tier2
update products set name = 'Foot Extraction Hole Cutter - With Straight Blade, Outside Edge and Bubble Level' where sku = '1002-49' and name = 'Foot Extraction - W ith Straight Blade,'; -- tier2
update products set name = '8 in. (20 cm) Hole Cutter (Complete)' where sku = '1005' and name = '8 In. Hole Cutter - 8 in. (20 cm) Hole Cutter (Complete)'; -- tier2
update products set name = 'HiO XACT™ with Inside Sharpened Blade' where sku = '1006-1' and name = 'X Act - HiO X ACT with Inside Sharpened Blade'; -- tier2
update products set name = 'HiO XACT™ with Outside Sharpened Blade' where sku = '1006-2' and name = 'X Act - HiO X ACT with Outside Sharpened Blade'; -- tier2
update products set name = 'Hole Cutter Blade, 7 1/2 in. (19 cm) Plain - Inside Sharpened Edge' where sku = '1007-01' and name = 'Hole Cutter Blade, Hole Cutter Blade, 7 1/2 in. (19 cm) Plain 7 1/2 in. (19 cm) Scalloped - Inside Sharpened Edge'; -- tier2
update products set name = 'Hole Cutter Blade, 7 1/2 in. (19 cm) Plain - Outside Sharpened Edge' where sku = '1007-02' and name = 'Hole Cutter Blade, Hole Cutter Blade, 7 1/2 in. (19 cm) Plain 7 1/2 in. (19 cm) Scalloped - Outside Sharpened Edge'; -- tier2
update products set name = 'Hole Cutter Blade, 7 1/2 in. (19 cm) Scalloped - Inside Sharpened Edge' where sku = '1008-01' and name = 'Hole Cutter Blade, Hole Cutter Blade, 7 1/2 in. (19 cm) Plain 7 1/2 in. (19 cm) Scalloped - Inside Sharpened Edge'; -- tier2
update products set name = 'Hole Cutter Blade, 7 1/2 in. (19 cm) Scalloped - Outside Sharpened Edge' where sku = '1008-02' and name = 'Hole Cutter Blade, Hole Cutter Blade, 7 1/2 in. (19 cm) Plain 7 1/2 in. (19 cm) Scalloped - Outside Sharpened Edge'; -- tier2
update products set name = 'HiO XACT™ Inside Sharpened Replacement Blade' where sku = '1010-01' and name = 'X Act - HiO X ACT Inside Sharpened Replacement Blade'; -- tier2
update products set name = 'HiO XACT™ Outside Sharpened Replacement Blade' where sku = '1010-02' and name = 'X Act - HiO X ACT Outside Sharpened Replacement Blade'; -- tier2
update products set name = 'HiO XACT™ Depth Gauge' where sku = '1033-1' and name = 'X Act - HiO X ACT Depth Gauge'; -- tier2
update products set name = 'HiO XACT™ Docking Station (fits all hole cutters)' where sku = '1033-2' and name = 'X Act - HiO X ACT Docking Station (fits all hole cutters)'; -- tier2
update products set name = 'OB Marker - 18 in. (46 cm) White ($12.75 ea.)' where sku = '11618-25' and name = 'OB Marker – White - 18 in. (46 cm) White ($12.75 ea.)'; -- tier2
update products set name = 'OB Marker - 24 in. (61 cm) White ($14.25 ea.)' where sku = '11620-25' and name = 'OB Marker – White - 24 in. (61 cm) White ($14.25 ea.)'; -- tier2
update products set name = 'OB Marker - 34 in. (86 cm) White ($15.25 ea.)' where sku = '11623-25' and name = 'OB Marker – White - 34 in. (86 cm) White ($15.25 ea.)'; -- tier2
update products set name = '12 in. (31 cm) Star Spiker with 54 in. (1.4 m) bent Orange Powder-coated Aluminum Handle' where sku = '13256' and name = 'Star Spiker - 12 in. (31 cm) Star Spiker with 54 in. (1.4 m) bent Orange Powder-coated Aluminum Handle'; -- tier2
update products set name = 'Accuform Green Edger' where sku = '13260' and name = 'Green Edger - Accuform Green Edger'; -- tier2
update products set name = 'AccuTrim Drive Tool' where sku = '13280' and name = 'Accutrim - AccuTrim Drive Tool'; -- tier2
update products set name = 'AccuTrim 7.75” Cutting Head' where sku = '13280-1' and name = 'Accutrim - AccuTrim 7.75” Cutting Head'; -- tier2
update products set name = 'AccuTrim 7.25” Cutting Head' where sku = '13280-2' and name = 'Accutrim - AccuTrim 7.25” Cutting Head'; -- tier2
update products set name = 'AccuTrim 6.90” Cutting Head' where sku = '13280-3' and name = 'Accutrim - AccuTrim 6.90” Cutting Head'; -- tier2
update products set name = 'AccuTrim 5.00” Cutting Head' where sku = '13280-4' and name = 'Accutrim - AccuTrim 5.00” Cutting Head'; -- tier2
update products set name = 'Portable base spike (sold separately) Set of 3' where sku = '321-3' and name = 'Portable Base - Portable base spike (sold separately) Set of 3'; -- tier2
update products set name = 'Igloo Water Cooler, 10 gal. (38 liter) Hunter Green' where sku = '3657' and name = 'Igloo Water Coolers - Igloo Water Cooler, 10 gal. (38 liter) Hunter Green'; -- tier2
update products set name = 'Igloo Water Cooler, 5 gal. (19 liter) Hunter Green' where sku = '3667' and name = 'Igloo Water Coolers - I gloo Water Cooler, 5 gal. (19 liter) Hunter Green'; -- tier2
update products set name = '2 in. (5 cm) Plug Stacker' where sku = '500102' and name = 'Plug Stacker - 2 in. (5 cm) Plug Stacker'; -- tier2
update products set name = '3 in. (8 cm) Plug Stacker' where sku = '500103' and name = 'Plug Stacker - 3 in. (8 cm) Plug Stacker'; -- tier2
update products set name = '7 in. (18 cm) Square Plugger, Cuts 3 in. (8 cm) Deep Plug' where sku = '501104' and name = 'Square Plugger — 7 In. (18 Cm) - 7 in. (18 cm) Square Plugger, Cuts 3 in. (8 cm) Deep Plug'; -- tier2
update products set name = '5 in. (13 cm) Hex-Plugger, Cuts 2 in. (5 cm) Deep Plug' where sku = '502105' and name = 'Hex-Pluggers — 5 In. & 7 In. (13 Cm & 18 Cm) - 5 in. (13 cm) Hex-Plugger, Cuts 2 in. (5 cm) Deep Plug'; -- tier2
update products set name = '7 in. (18 cm) Hex-Plugger, Cuts 2 in. (5 cm) Deep Plug' where sku = '502107' and name = 'Hex-Pluggers — 5 In. & 7 In. (13 Cm & 18 Cm) - 7 in. (18 cm) Hex-Plugger, Cuts 2 in. (5 cm) Deep Plug'; -- tier2
update products set name = '7 in. (18 cm) Hex-Plugger, Cuts 3 in. (8 cm) Deep Plug' where sku = '502108' and name = 'Hex-Pluggers — 5 In. & 7 In. (13 Cm & 18 Cm) - 7 in. (18 cm) Hex-Plugger, Cuts 3 in. (8 cm) Deep Plug'; -- tier2
update products set name = '9 in. (23 cm) Adjustable Hex-Plugger, Cuts 2 in. to 5 in. (5 cm to 13 cm) Deep Plug' where sku = '502119' and name = 'Adjustable Depth Hex-Plugger — 9 In. (23 Cm) - 9 in. (23 cm) Adjustable Hex-Plugger, Cuts 2 in. to 5 in. (5 cm to 13 cm) Deep Plug'; -- tier2
update products set name = 'Sod Stripper with 2 in. (5 cm) Blade' where sku = '510212' and name = 'Sod Stripper New - Sod Stripper with 2 in. (5 cm) Blade'; -- tier2
update products set name = 'Sod Stripper with 3 in. (8 cm) Blade' where sku = '510213' and name = 'Sod Stripper New - Sod Stripper with 3 in. (8 cm) Blade'; -- tier2
update products set name = 'Sod Stripper with 5 in. (13 cm) Blade' where sku = '510215' and name = 'Sod Stripper New - Sod Stripper with 5 in. (13 cm) Blade'; -- tier2
update products set name = 'Sod Stripper with 7 in. (18 cm) Blade' where sku = '510217' and name = 'Sod Stripper New - Sod Stripper with 7 in. (18 cm) Blade'; -- tier2
update products set name = 'Sod Stripper with 7 in. x 2 in. (18 cm x 5 cm) Deep Cut Blade' where sku = '510218' and name = 'Sod Stripper New - Sod Stripper with 7 in. x 2 in. (18 cm x 5 cm) Deep Cut Blade'; -- tier2
update products set name = 'Sod Stripper Combo with 2 in., 3 in., 5 in. and 7 in. (5 cm, 8 cm, 13 cm and 18 cm) Blades – Best Value' where sku = '510220' and name = 'Sod Stripper New - Sod Stripper Combo with 2 in., 3 in., 5 in. and 7 in. (5 cm, 8 cm, 13 cm and 18 cm) Blades – Best Value'; -- tier2
update products set name = 'Sod Stripper Combo with 4 Blades plus 7 in. x 2 in. (18 cm x 5 cm) Deep Cut Blade – Best Value' where sku = '510221' and name = 'Sod Stripper New - Sod Stripper Combo with 4 Blades plus 7 in. x 2 in. (18 cm x 5 cm) Deep Cut Blade – Best Value'; -- tier2
update products set name = 'Quickcut Irrigation Head Trimmer with 7 in. (18 cm) Fixed Blade' where sku = '530545' and name = 'Quickcut Irrigation Head Trimmer - Trimmer with 7 in. (18 cm) Fixed Blade'; -- tier2
update products set name = 'Quickcut Irrigation Head Trimmer with 7 1/2 in. (19 cm) Fixed Blade' where sku = '530546' and name = 'Quickcut Irrigation Head Trimmer - Trimmer with 7 1/2 in. (19 cm) Fixed Blade'; -- tier2
update products set name = 'Quickcut Irrigation Head Trimmer with Short Adjustable Serrated Blade' where sku = '530547' and name = 'Quickcut Irrigation Head Trimmer - Trimmer with Short Adjustable Serrated Blade'; -- tier2
update products set name = 'Quickcut Irrigation Head Trimmer with Long Adjustable Serrated Blade' where sku = '530548' and name = 'Quickcut Irrigation Head Trimmer - Trimmer with Long Adjustable Serrated Blade'; -- tier2
update products set name = '13 in. (33 cm) Quick Seed' where sku = '543564' and name = 'Quick Seed - 13 in. (33 cm) Quick Seed'; -- tier2
update products set name = 'Round Trash Container - 10-Gallon - Black' where sku = '625500' and name = '10-Gallon 20-Gallon - Black'; -- tier2
update products set name = 'Round Trash Container - 10-Gallon - Brown' where sku = '625502' and name = '10-Gallon 20-Gallon - Brown'; -- tier2
update products set name = 'Round Trash Container - 10-Gallon - Green' where sku = '625504' and name = '10-Gallon 20-Gallon - Green'; -- tier2
update products set name = 'Round Trash Container - 20-Gallon - Black' where sku = '625520' and name = '10-Gallon 20-Gallon - Black'; -- tier2
update products set name = 'Round Trash Container - 20-Gallon - Brown' where sku = '625522' and name = '10-Gallon 20-Gallon - Brown'; -- tier2
update products set name = 'Round Trash Container - 20-Gallon - Green' where sku = '625524' and name = '10-Gallon 20-Gallon - Green'; -- tier2
update products set name = 'Folding Bag Stand - No Cup Holder - Black' where sku = '692200' and name = 'Cup Holder No Cup Holder - Black'; -- tier2
update products set name = 'Folding Bag Stand - No Cup Holder - Black & Brown' where sku = '692201' and name = 'Cup Holder No Cup Holder - Black & Brown'; -- tier2
update products set name = 'Folding Bag Stand - No Cup Holder - Brown' where sku = '692202' and name = 'Cup Holder No Cup Holder - Brown'; -- tier2
update products set name = 'Folding Bag Stand - No Cup Holder - Black & Green' where sku = '692203' and name = 'Cup Holder No Cup Holder - Black & Green'; -- tier2
update products set name = 'Folding Bag Stand - No Cup Holder - Green' where sku = '692204' and name = 'Cup Holder No Cup Holder - Green'; -- tier2
update products set name = 'Folding Bag Stand - No Cup Holder - Brown & Green' where sku = '692205' and name = 'Cup Holder No Cup Holder - Brown & Green'; -- tier2
update products set name = 'Folding Bag Stand - Cup Holder - Black' where sku = '692210' and name = 'Cup Holder No Cup Holder - Black'; -- tier2
update products set name = 'Folding Bag Stand - Cup Holder - Black & Brown' where sku = '692211' and name = 'Cup Holder No Cup Holder - Black & Brown'; -- tier2
update products set name = 'Folding Bag Stand - Cup Holder - Brown' where sku = '692212' and name = 'Cup Holder No Cup Holder - Brown'; -- tier2
update products set name = 'Folding Bag Stand - Cup Holder - Black & Green' where sku = '692213' and name = 'Cup Holder No Cup Holder - Black & Green'; -- tier2
update products set name = 'Folding Bag Stand - Cup Holder - Green' where sku = '692214' and name = 'Cup Holder No Cup Holder - Green'; -- tier2
update products set name = 'Folding Bag Stand - Cup Holder - Brown & Green' where sku = '692215' and name = 'Cup Holder No Cup Holder - Brown & Green'; -- tier2
update products set name = 'Round Club Washer - Replacement Brush, Each Side' where sku = '692270-1' and name = 'Round Club Washer - Club Washer Replacement Brush, Each Side'; -- tier2
update products set name = 'Solid-Color Flags — 200 Denier - Red - Tube-Style' where sku = '8102' and name = 'Solid-Color Flags — 200 Denier Solid-Color Flags — 400 Denier - Tube-Style'; -- tier2
update products set name = 'Solid-Color Flags — 200 Denier - White - Tube-Style' where sku = '8112' and name = 'Solid-Color Flags — 200 Denier Solid-Color Flags — 400 Denier - Tube-Style'; -- tier2
update products set name = 'Solid-Color Flags — 200 Denier - Blue - Tube-Style' where sku = '8122' and name = 'Solid-Color Flags — 200 Denier Solid-Color Flags — 400 Denier - Tube-Style'; -- tier2
update products set name = 'Solid-Color Flags — 200 Denier - Color Flag Set (3 Red, 3 White, 3 Blue) - Tube-Style' where sku = '8126' and name = 'Solid-Color Flags — 200 Denier Solid-Color Flags — 400 Denier - Tube-Style'; -- tier2
update products set name = 'Solid-Color Flags — 200 Denier - Yellow - Tube-Style' where sku = '8132' and name = 'Solid-Color Flags — 200 Denier Solid-Color Flags — 400 Denier - Tube-Style'; -- tier2
update products set name = 'Solid-Color Flags — 200 Denier - Orange - Tube-Style' where sku = '8142' and name = 'Solid-Color Flags — 200 Denier Solid-Color Flags — 400 Denier - Tube-Style'; -- tier2
update products set name = 'Solid-Color Flags — 200 Denier - Green - Tube-Style' where sku = '8162' and name = 'Solid-Color Flags — 200 Denier Solid-Color Flags — 400 Denier - Tube-Style'; -- tier2
update products set name = 'Solid-Color Flags — 200 Denier - Pink - Tube-Style' where sku = '8164' and name = 'Solid-Color Flags — 200 Denier Solid-Color Flags — 400 Denier - Tube-Style'; -- tier2
update products set name = 'Tournament Jr. Marker/Flag Sets - Black & White Flagstick with Black & White Flag' where sku = '9113-9' and name = 'Cupless Jr. Flagstick Marker/Flag Sets - Black & Yellow Flagstick with Black & Yellow Flag Black & White Flagstick with Black & White Flag'; -- tier2
update products set name = 'Tournament Wooden Practice Green Markers - Wooden Knob Practice Green Marker (Permanently fixed knob makes a flag unnecessary)' where sku = '9121' and name = 'T Ournament Wooden Practice Green Markers (Permanently fixed knob makes a'; -- tier2
update products set name = 'Tournament Wooden Practice Green Markers - Cupless Wooden Knob Practice Green Marker (Permanently fixed knob makes a flag unnecessary)' where sku = '9121-2' and name = 'T Ournament Wooden Practice Green Markers - Cupless Wooden Knob Practice Green Marker (Permanently fixed knob makes a'; -- tier2
update products set name = 'Custom Laser Engraved Cupless Wooden Knob Practice Green Marker (Minimum quantity of 9)' where sku = '9124-2' and name = 'New - Custom Laser Engraved Cupless Wooden Knob Practice Green Marker (Minimum quantity of 9)'; -- tier2
update products set name = 'Cupless Jr. Flagstick Marker/Flag Sets - Black & Yellow Flagstick with Black & Yellow Flag' where sku = '9195-29' and name = 'Cupless Jr. Flagstick Marker/Flag Sets - Black & Yellow Flagstick with Black & Yellow Flag Black & White Flagstick with Black & White Flag'; -- tier2
update products set name = '8 in. (20 cm) Big Cup' where sku = '925' and name = '8 In. Cup - 8 in. (20 cm) Big Cup'; -- tier2
update products set name = 'Jr. Flags Numbered — 200 Denier - White on Red 1–9' where sku = '9251' and name = 'Jr. Flags Solid — 400 Denier Numbered — 200 Denier - White on Red 1–9'; -- tier2
update products set name = 'Jr. Flags Numbered — 200 Denier - Red on White 1–9' where sku = '9261' and name = 'Jr. Flags Solid — 400 Denier Numbered — 200 Denier - Red on White 1–9'; -- tier2
update products set name = 'Jr. Flags Numbered — 200 Denier - Black on Yellow 1–9' where sku = '9281' and name = 'Jr. Flags Solid — 400 Denier Numbered — 200 Denier - Black on Yellow 1–9'; -- tier2
update products set name = 'Jr. Flags Solid — 400 Denier - Red' where sku = '9400' and name = 'Jr. Flags Solid — 400 Denier Numbered — 200 Denier'; -- tier2
update products set name = 'Jr. Flags Solid — 400 Denier - White' where sku = '9401' and name = 'Jr. Flags Solid — 400 Denier Numbered — 200 Denier - White'; -- tier2
update products set name = 'Jr. Flags Solid — 400 Denier - Blue' where sku = '9402' and name = 'Jr. Flags Solid — 400 Denier Numbered — 200 Denier - Blue'; -- tier2
update products set name = 'Jr. Flags Solid — 400 Denier - Yellow' where sku = '9403' and name = 'Jr. Flags Solid — 400 Denier Numbered — 200 Denier - Yellow'; -- tier2
update products set name = 'Protect Bunker Rake Handles, Handle Decals And Grips - Rubber Grips, sold in sets of 10 (not shown)' where sku = '974-10' and name = 'Protect Bunker Rake Handles, Handle Decals And Grips - Rubber Grips, sold in sets of 10 (not shown) (Set of 10)'; -- tier2
update products set name = 'Sure Putt Practice Green System (includes Hole Cutter, 3 Cups and Cup Puller)' where sku = 'PA-10710' and name = 'Sure Putt Practice Green System - Sure Putt System (includes Hole Cutter, 3 Cups and Cup Puller)'; -- tier2
update products set name = 'Steel Marker - Red' where sku = '05200' and name = 'Steel Marker Saf-T Marker - Red'; -- tier2
update products set name = 'Steel Marker - White' where sku = '05201' and name = 'Steel Marker Saf-T Marker - White'; -- tier2
update products set name = 'Steel Marker - Blue' where sku = '05202' and name = 'Steel Marker Saf-T Marker - Blue'; -- tier2
update products set name = 'Steel Marker - Yellow' where sku = '05203' and name = 'Steel Marker Saf-T Marker - Yellow'; -- tier2
update products set name = 'Steel Marker - Black' where sku = '05205' and name = 'Steel Marker Saf-T Marker - Black'; -- tier2
update products set name = 'Plain Dimple-T Marker - Red' where sku = '05250' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker'; -- tier2
update products set name = 'Plain Dimple-T Marker - White' where sku = '05251' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker - for decal information'; -- tier2
update products set name = 'Plain Dimple-T Marker - Blue' where sku = '05252' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker'; -- tier2
update products set name = 'Plain Dimple-T Marker - Yellow' where sku = '05253' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker'; -- tier2
update products set name = 'Plain Dimple-T Marker - Black' where sku = '05255' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker - Red'; -- tier2
update products set name = 'Plain Dimple-T Marker - Silver' where sku = '05256' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker - White'; -- tier2
update products set name = 'Plain Dimple-T Marker - Gold' where sku = '05257' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker - Blue'; -- tier2
update products set name = 'Plain Dimple-T Marker - Orange' where sku = '05258' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker - Yellow'; -- tier2
update products set name = 'Plain Dimple-T Marker - Green' where sku = '05259' and name = 'Personalized Plain Dimple-T Marker Dimple-T Marker - Black'; -- tier2
update products set name = 'Timber Tee Marker - Red' where sku = '05610' and name = 'Timber Tee Marker Oak Tee Marker - Red'; -- tier2
update products set name = 'Timber Tee Marker - White' where sku = '05611' and name = 'Timber Tee Marker Oak Tee Marker - White'; -- tier2
update products set name = 'Timber Tee Marker - Blue' where sku = '05612' and name = 'Timber Tee Marker Oak Tee Marker - Blue'; -- tier2
update products set name = 'Timber Tee Marker - Yellow' where sku = '05613' and name = 'Timber Tee Marker Oak Tee Marker - Yellow'; -- tier2
update products set name = 'Timber Tee Marker - Black' where sku = '05614' and name = 'Timber Tee Marker Oak Tee Marker - Black'; -- tier2
update products set name = 'Timber Tee Marker - Gold' where sku = '05615' and name = 'Timber Tee Marker Oak Tee Marker - Gold'; -- tier2
update products set name = 'Timber Tee Marker - Orange' where sku = '05616' and name = 'Timber Tee Marker Oak Tee Marker - Orange'; -- tier2
update products set name = 'Timber Tee Marker - Green' where sku = '05617' and name = 'Timber Tee Marker Oak Tee Marker - Green'; -- tier2
update products set name = 'Timber Tee Marker - Purple' where sku = '05618' and name = 'Timber Tee Marker Oak Tee Marker - Purple'; -- tier2
update products set name = 'Timber Tee Marker with Custom Decal - Custom' where sku = '05619' and name = 'Timber Tee Marker Oak Tee Marker - Custom'; -- tier2
update products set name = 'Crown Aluminum Marker - Red' where sku = '05700' and name = 'Crown Aluminum Tilted Block Marker Tee Marker'; -- tier2
update products set name = 'Crown Aluminum Marker - White' where sku = '05701' and name = 'Crown Aluminum Tilted Block Marker Tee Marker - Red'; -- tier2
update products set name = 'Crown Aluminum Marker - Blue' where sku = '05702' and name = 'Crown Aluminum Tilted Block Marker Tee Marker - White'; -- tier2
update products set name = 'Crown Aluminum Marker - Yellow' where sku = '05703' and name = 'Crown Aluminum Tilted Block Marker Tee Marker - Blue'; -- tier2
update products set name = 'Crown Aluminum Marker - Black' where sku = '05705' and name = 'Crown Aluminum Tilted Block Marker Tee Marker - Yellow'; -- tier2
update products set name = 'Crown Aluminum Marker - Green' where sku = '05709' and name = 'Crown Aluminum Tilted Block Marker Tee Marker - Black'; -- tier2
update products set name = 'Crown Aluminum Marker - Pink' where sku = '05710' and name = 'Crown Aluminum Tilted Block Marker Tee Marker - Green'; -- tier2
update products set name = 'Steel Fairway Distance Marker - Red' where sku = '09200' and name = 'Green Line TM Yardage Marker Steel Fairway Distance Marker - Red'; -- tier2
update products set name = 'Steel Fairway Distance Marker - White' where sku = '09201' and name = 'Green Line TM Yardage Marker Steel Fairway Distance Marker - White'; -- tier2
update products set name = 'Steel Fairway Distance Marker - Blue' where sku = '09202' and name = 'Green Line TM Yardage Marker Steel Fairway Distance Marker'; -- tier2
update products set name = 'Steel Fairway Distance Marker - Yellow' where sku = '09203' and name = 'Green Line TM Yardage Marker Steel Fairway Distance Marker - Yellow'; -- tier2
update products set name = 'Recycled Dimple-T Broken Tee Caddie - Black' where sku = '100600BK' and name = 'Recycled Broken Tee Caddie Dimple-T Broken Tee Caddie - Black'; -- tier2
update products set name = 'Recycled Dimple-T Broken Tee Caddie - Brown' where sku = '100600BR' and name = 'Recycled Broken Tee Caddie Dimple-T Broken Tee Caddie - Brown'; -- tier2
update products set name = 'Recycled Dimple-T Broken Tee Caddie - Green' where sku = '100600GN' and name = 'Recycled Broken Tee Caddie Dimple-T Broken Tee Caddie - Green'; -- tier2
update products set name = 'Aluminum Erasable Information Sign' where sku = '10330' and name = 'Aluminum Erasable Information Sign - Erasable Aluminum Sign'; -- tier2
update products set name = 'Litter Caddie™ Liner - Black' where sku = '13850' and name = 'Litter Caddie TM Liner - Black Liner'; -- tier2
update products set name = 'Litter Caddie™ Liner - Black' where sku = '13870' and name = 'Litter Caddie TM Liner - Black Liner'; -- tier2
update products set name = 'Deluxe Scrusher® Handle' where sku = '14050' and name = 'Deluxe Scrusher ® Handle - Deluxe Scrusher Handle'; -- tier2
update products set name = 'Duo-Kleener™ - Replacement Brush' where sku = '14252' and name = 'Console Mount Duo-Kleener TM With Brush Stand - Replacement Brush'; -- tier2
update products set name = 'Spike Kleener™ Deluxe Compressed Air Shoe Cleaner - Black' where sku = '14750' and name = 'Spike Kleener TM Deluxe Compressed Air Shoe Cleaner - Black - Spike Kleener'; -- tier2
update products set name = 'Vertical Post Mount with Brush' where sku = '14950' and name = 'Vertical Post Mount With Brush - Vertical Post Mount w/ Brush'; -- tier2
update products set name = 'Recycled Plastic PVC Penalty Markers - Removable with Spikes - White' where sku = '16700' and name = 'Recycled Plastic Pvc Penalty Penalty Markers - Markers - Removable With Spikes - White'; -- tier2
update products set name = 'Recycled Plastic PVC Penalty Markers - Removable with Spikes - Yellow' where sku = '16725' and name = 'Recycled Plastic Pvc Penalty Penalty Markers - Markers - Removable With Spikes - Yellow'; -- tier2
update products set name = 'Recycled Plastic PVC Penalty Markers - Removable with Spikes - Red' where sku = '16750' and name = 'Recycled Plastic Pvc Penalty Penalty Markers - Markers - Removable With Spikes - Red'; -- tier2
update products set name = 'Recycled Plastic PVC Penalty Markers - Removable with Spikes - Blue' where sku = '16775' and name = 'Recycled Plastic Pvc Penalty Penalty Markers - Markers - Removable With Spikes - Blue'; -- tier2
update products set name = 'MagnaTech™ Budget Cup' where sku = '18410' and name = 'Riji Cup Magnatech TM Budget Cup'; -- tier2
update products set name = 'MagnaTech™ Budget Cup - Set of 18 Cups + 1 Cup Setter' where sku = '18418' and name = 'Riji Cup Magnatech TM Budget Cup'; -- tier2
update products set name = 'Oak Broken Tee Caddie - Black - (White decal)' where sku = '19000' and name = 'Broken Tee Caddie Oak Broken Tee Caddie - Black - (White decal)'; -- tier2
update products set name = 'Oak Broken Tee Caddie - Yellow - (Black decal)' where sku = '19015' and name = 'Broken Tee Caddie Oak Broken Tee Caddie - Yellow - (Black decal)'; -- tier2
update products set name = 'Oak Broken Tee Caddie - Red - (White decal)' where sku = '19025' and name = 'Broken Tee Caddie Oak Broken Tee Caddie - Red - (White decal)'; -- tier2
update products set name = 'Oak Broken Tee Caddie - Green - (White decal)' where sku = '19050' and name = 'Broken Tee Caddie Oak Broken Tee Caddie - Green - (White decal)'; -- tier2
update products set name = 'Oak Broken Tee Caddie - Blue - (White decal)' where sku = '19075' and name = 'Broken Tee Caddie Oak Broken Tee Caddie - Blue - (White decal)'; -- tier2
update products set name = 'Oak Broken Tee Caddie - Orange - (White decal)' where sku = '19085' and name = 'Broken Tee Caddie Oak Broken Tee Caddie - Orange - (White decal)'; -- tier2
update products set name = 'Oak Broken Tee Caddie - White - (Black decal)' where sku = '19095' and name = 'Broken Tee Caddie Oak Broken Tee Caddie - White - (Black decal)'; -- tier2
update products set name = '5-Gallon (19 L) Recycled Round Trash Container - Black' where sku = '200100BK' and name = '10-Gallon (38 L) Recycled 5-Gallon (19 L) Square Trash Recycled Round Container Trash Container - Black'; -- tier2
update products set name = '5-Gallon (19 L) Recycled Round Trash Container - Brown' where sku = '200100BR' and name = '10-Gallon (38 L) Recycled 5-Gallon (19 L) Square Trash Recycled Round Container Trash Container - Brown'; -- tier2
update products set name = '5-Gallon (19 L) Recycled Round Trash Container - Green' where sku = '200100GN' and name = '10-Gallon (38 L) Recycled 5-Gallon (19 L) Square Trash Recycled Round Container Trash Container - Green'; -- tier2
update products set name = 'Recycled Round Trash Container - 20-Gallon (76 L) - Black' where sku = '200180BK' and name = 'Recycled Round 20-Gallon (76 L) Trash Containers Recycled Slatted Trash Container - Black'; -- tier2
update products set name = 'Recycled Round Trash Container - 20-Gallon (76 L) - Brown' where sku = '200180BR' and name = 'Recycled Round 20-Gallon (76 L) Trash Containers Recycled Slatted Trash Container - Brown'; -- tier2
update products set name = 'Recycled Round Trash Container - 20-Gallon (76 L) - Green' where sku = '200180GN' and name = 'Recycled Round 20-Gallon (76 L) Trash Containers Recycled Slatted Trash Container - Green'; -- tier2
update products set name = 'Recycled Round Trash Container - 32-Gallon (121 L) - Black' where sku = '200190BK' and name = 'Recycled Round 20-Gallon (76 L) Trash Containers Recycled Slatted Trash Container - Black'; -- tier2
update products set name = 'Recycled Round Trash Container - 32-Gallon (121 L) - Brown' where sku = '200190BR' and name = 'Recycled Round 20-Gallon (76 L) Trash Containers Recycled Slatted Trash Container - Brown'; -- tier2
update products set name = 'Recycled Round Trash Container - 32-Gallon (121 L) - Green' where sku = '200190GN' and name = 'Recycled Round 20-Gallon (76 L) Trash Containers Recycled Slatted Trash Container - Green'; -- tier2
update products set name = 'Open Base Water Station - Black' where sku = '200320BK' and name = 'Open Base Water Deluxe Double Station Water Station - Black'; -- tier2
update products set name = 'Open Base Water Station - Brown' where sku = '200320BR' and name = 'Open Base Water Deluxe Double Station Water Station - Brown'; -- tier2
update products set name = 'Open Base Water Station - Green' where sku = '200320GN' and name = 'Open Base Water Deluxe Double Station Water Station - Green'; -- tier2
update products set name = 'Tripod Water Station - Black' where sku = '200340BK' and name = 'Tripod Water Deluxe Tripod Station Water Station - Black'; -- tier2
update products set name = 'Tripod Water Station - Brown' where sku = '200340BR' and name = 'Tripod Water Deluxe Tripod Station Water Station - Brown'; -- tier2
update products set name = 'Tripod Water Station - Green' where sku = '200340GN' and name = 'Tripod Water Deluxe Tripod Station Water Station - Green'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - Red' where sku = '20430' and name = 'Timber Tee Marker Oak Tee Marker - Red'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - White' where sku = '20431' and name = 'Timber Tee Marker Oak Tee Marker - White'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - Blue' where sku = '20432' and name = 'Timber Tee Marker Oak Tee Marker - Blue'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - Yellow' where sku = '20433' and name = 'Timber Tee Marker Oak Tee Marker - Yellow'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - Black' where sku = '20434' and name = 'Timber Tee Marker Oak Tee Marker - Black'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - Gold' where sku = '20435' and name = 'Timber Tee Marker Oak Tee Marker - Gold'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - Orange' where sku = '20436' and name = 'Timber Tee Marker Oak Tee Marker - Orange'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - Green' where sku = '20437' and name = 'Timber Tee Marker Oak Tee Marker - Green'; -- tier2
update products set name = 'Timber Tee Marker - Decal Only - Purple' where sku = '20438' and name = 'Timber Tee Marker Oak Tee Marker - Purple'; -- tier2
update products set name = 'Timber Tee Marker - Custom Decal Only' where sku = '20439' and name = 'Oak Timber Tee Marker Tee Marker - Decal Only*'; -- tier2
update products set name = 'Green Line Logo Charge* NET' where sku = '21300GL' and name = 'Customize Your Green Line Products! - Green Line Logo Charge* NET'; -- tier2
update products set name = 'Double-Sided Screen Print NET' where sku = '21375' and name = '4. Double-Sided Customization - Double-Sided Screen Print NET'; -- tier2
update products set name = 'Range Flags - Plain Flags (Each) - Red' where sku = '22010' and name = 'Range Flags Vertical Range Flag - Red'; -- tier2
update products set name = 'Range Flags - Plain Flags (Each) - White' where sku = '22020' and name = 'Range Flags Vertical Range Flag - White'; -- tier2
update products set name = 'Range Flags - Plain Flags (Each) - Yellow' where sku = '22030' and name = 'Range Flags Vertical Range Flag - Yellow'; -- tier2
update products set name = 'Range Flags - Plain Flags (Each) - Orange' where sku = '22040' and name = 'Range Flags Vertical Range Flag - Orange'; -- tier2
update products set name = 'Range Flags - Plain Flags (Each) - Medium Blue' where sku = '22050' and name = 'Range Flags Vertical Range Flag - Medium Blue'; -- tier2
update products set name = 'Range Flags - Plain Flags (Each) - Green' where sku = '22060' and name = 'Range Flags Vertical Range Flag - Green'; -- tier2
update products set name = 'Range Flags - Plain Flags (Each) - Black' where sku = '22070' and name = 'Range Flags Vertical Range Flag - Black'; -- tier2
update products set name = 'Range Flags - Numbered Flags (Set of 5) - White' where sku = '22115' and name = 'Range Flags Vertical Range Flag - White'; -- tier2
update products set name = 'Range Flags - Numbered Flags (Set of 5) - Red' where sku = '22116' and name = 'Range Flags Vertical Range Flag - Red'; -- tier2
update products set name = 'Customized Dye-Sublimated Flags - 200 Denier Polyester*' where sku = '25752' and name = 'Customized Dye-Sublimated Flags - Customized 200 Denier Polyester*'; -- tier2
update products set name = 'Customized Dye-Sublimated Flags - Heavy-Weave Polyester' where sku = '25852' and name = 'Customized Dye-Sublimated Flags - Customized Heavy-Weave Polyester'; -- tier2
update products set name = 'Easymark™ w/ Rod**' where sku = '26750' and name = 'Easymark TM System - EasyMark w/ Rod**'; -- tier2
update products set name = 'Turfmaster Hole Cutter' where sku = '28000' and name = 'Holemaster TM Hole Cutter Turfmaster Hole Cutter'; -- tier2
update products set name = 'Turfmaster Hole Cutter - Replacement Blades' where sku = '28002' and name = 'Holemaster TM Hole Cutter Turfmaster Hole Cutter - Replacement Blades'; -- tier2
update products set name = 'Hole Cutter - Rubber Mallet' where sku = '28102' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Holemaster™ Hole Cutter' where sku = '28350' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Holemaster™ Hole Cutter - Replacement Blade' where sku = '28352' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Pro II Hole Cutter - 4¼" (10.8 cm) Straight Shell (sharpened inside)' where sku = '28700' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Pro II Hole Cutter - 6" (15.2 cm) Straight Shell' where sku = '28775' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Diamond Laser Cut Replacement Shell - 6" (15.2 cm) Straight Shell (sharpened inside, Pro II only)' where sku = '28777' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter - Straight Shell*'; -- tier2
update products set name = 'Pro II Hole Cutter - 8" (20.3 cm) Straight Shell (sharpened inside)' where sku = '28785' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Diamond Laser Cut Replacement Shell - 8" (20.3 cm) Straight Shell (sharpened inside, Pro II only)' where sku = '28787' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter - Straight Shell*'; -- tier2
update products set name = 'Pro II Hole Cutter - 4¼" (10.8 cm) Scalloped Shell (sharpened inside)' where sku = '28800' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Pro II Hole Cutter - 4¼" (10.8 cm) Scalloped Shell (sharpened outside)' where sku = '28801' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Diamond Laser Cut Replacement Shell - 4¼" (10.8 cm) Straight Shell (sharpened inside)' where sku = '28927' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Diamond Laser Cut Replacement Shell - 4¼" (10.8 cm) Scalloped Shell (sharpened inside)' where sku = '28952' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Diamond Laser Cut Replacement Shell - 4¼" (10.8 cm) Scalloped Shell (sharpened outside)' where sku = '28953' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Magnum™ Hole Cutter - 4¼" (10.8 cm) Straight Shell (sharpened inside)' where sku = '28960' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Magnum™ Hole Cutter - 4¼" (10.8 cm) Scalloped Shell (sharpened inside)' where sku = '28970' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Magnum™ Hole Cutter - 4¼" (10.8 cm) Scalloped Shell (sharpened outside)' where sku = '28980' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Diamond Laser Cut Replacement Shell - 4¼" (10.8 cm) Scalloped Shell (sharpened inside, for side mounted hole cutters)' where sku = '28990' and name = 'Magnum TM Hole Cutter Pro Ii Hole Cutter'; -- tier2
update products set name = 'Hammerstrike Hole Cutter w/ Straight Shell' where sku = '29060' and name = 'Hammerstrike Hole Cutter - Hammerstrike w/ Straight Shell**'; -- tier2
update products set name = 'Irrigation Head Trimmer - Replacement Blade' where sku = '29601' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer - Replacement Blade'; -- tier2
update products set name = 'Heavy-Duty Irrigation Head Trimmer - Handle Only' where sku = '29900' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer'; -- tier2
update products set name = 'Heavy-Duty Irrigation Head Trimmer - 5" (12.7 cm) Head' where sku = '29905' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer'; -- tier2
update products set name = 'Heavy-Duty Irrigation Head Trimmer - 6" (15.2 cm) Head' where sku = '29906' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer'; -- tier2
update products set name = 'Heavy-Duty Irrigation Head Trimmer - 7" (17.8 cm) Head' where sku = '29907' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer'; -- tier2
update products set name = 'Heavy-Duty Irrigation Head Trimmer - 8" (20.3 cm) Head' where sku = '29908' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer'; -- tier2
update products set name = 'Heavy-Duty Irrigation Head Trimmer - 9" (22.9 cm) Head' where sku = '29909' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer'; -- tier2
update products set name = 'Heavy-Duty Irrigation Head Trimmer - 10" (25.4 cm) Head' where sku = '29910' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer'; -- tier2
update products set name = 'Heavy-Duty Irrigation Head Trimmer - 11" (27.9 cm) Head' where sku = '29911' and name = 'Irrigation Head Heavy-Duty Irrigation Trimmer Head Trimmer'; -- tier2
update products set name = 'Console Mount Duo-Kleener™ with Brush' where sku = '36156B' and name = 'Console Mount Duo-Kleener TM With Brush Stand - Console Mount w/ Brush'; -- tier2
update products set name = 'Duo-Kleener™ Stand' where sku = '36650' and name = 'Console Mount Duo-Kleener TM With Brush Stand - Duo-Kleener Stand'; -- tier2
update products set name = 'Bag Caddie™ - Black' where sku = '36800' and name = 'Bag Caddie TM Bag Stand - Bag Stand - Green'; -- tier2
update products set name = 'Easymark™ II*' where sku = '37300' and name = 'Easymark TM System - EasyMark II*'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 12" (30 cm) Square with Spike - Green' where sku = '37850' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 12" (30 cm) Square with Spike - Black' where sku = '37875' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 24" (61 cm) Square with Spike - Green' where sku = '37950' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 24" (61 cm) Square with Spike - Black' where sku = '37975' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 18" (46 cm) Square with Spike - Green' where sku = '38050' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 18" (46 cm) Square with Spike - Black' where sku = '38075' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 12" (30 cm) Round with Spike - Green' where sku = '38160' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 24" (61 cm) Round with Spike - Green' where sku = '38260' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Recycled Plastic Rope Stakes - 18" (46 cm) Round with Spike - Green' where sku = '38360' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Green Line™ Premium Rope Stakes - 12" (30 cm) Square with Spike - Green' where sku = '42012' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Green Line™ Premium Rope Stakes - 18" (46 cm) Square with Spike - Green' where sku = '42018' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Green Line™ Premium Rope Stakes - 24" (61 cm) Square with Spike - Green' where sku = '42024' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Green Line™ Premium Rope Stakes - 12" (30 cm) Square with Spike - Black' where sku = '42112' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Green Line™ Premium Rope Stakes - 18" (46 cm) Square with Spike - Black' where sku = '42118' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Green Line™ Premium Rope Stakes - 24" (61 cm) Square with Spike - Black' where sku = '42124' and name = 'Green Line TM Premium Rope Stakes Recycled Plastic Rope Stakes'; -- tier2
update products set name = 'Cooler Cover Lock w/ Padlock' where sku = '45700' and name = 'Cooler Cover Lock - Cooler Cover Lock w/ Padlock'; -- tier2
update products set name = 'Signature Tilted Tee Marker' where sku = '500009' and name = 'Signature Tilted Block Tee Marker - Signature Tilted Tee Marker'; -- tier2
update products set name = 'Drag Brush Only' where sku = '52000' and name = 'Drag Brush Coco Fiber Drag Mat - Drag Brush Only'; -- tier2
update products set name = 'Drag Brush - Single Replacement Brush' where sku = '52013' and name = 'Drag Brush Coco Fiber Drag Mat - Single Replacement Brush'; -- tier2
update products set name = 'Drag Brush Extension - Set of 2' where sku = '52050' and name = 'Drag Brush Coco Fiber Drag Mat'; -- tier2
update products set name = 'Drag Brush Extension - Single Replacement Brush' where sku = '52063' and name = 'Drag Brush Coco Fiber Drag Mat'; -- tier2
update products set name = 'Coco Fiber Drag Mop' where sku = '53060' and name = 'Coco Fiber Drag Mop - Coco Drag Mop'; -- tier2
update products set name = 'E-Zee™ White Tool' where sku = '55600' and name = 'E-Zee TM White Hole Whitener System - E-ZEE White Tool'; -- tier2
update products set name = 'Magnum™ Maintenance Rake (Straight Tooth) - 24" (61 cm) Head' where sku = '71124' and name = 'Magnum TM Maintenance Magnum Landscape Rake (Sifting Tooth) Rake (Straight Tooth) - 24" (61 cm) Head'; -- tier2
update products set name = 'Magnum™ Maintenance Rake (Straight Tooth) - 30" (76 cm) Head' where sku = '71130' and name = 'Magnum TM Maintenance Magnum Landscape Rake (Sifting Tooth) Rake (Straight Tooth) - 30" (76 cm) Head'; -- tier2
update products set name = 'Magnum™ Maintenance Rake (Straight Tooth) - 36" (91 cm) Head' where sku = '71136' and name = 'Magnum TM Maintenance Magnum Landscape Rake (Sifting Tooth) Rake (Straight Tooth) - 36" (91 cm) Head'; -- tier2
update products set name = 'Magnum™ Maintenance Rake (Straight Tooth) - 42" (107 cm) Head' where sku = '71142' and name = 'Magnum TM Maintenance Magnum Landscape Rake (Sifting Tooth) Rake (Straight Tooth) - 42" (107 cm) Head'; -- tier2
update products set name = 'Magnum™ Double Duty Rake' where sku = '71836' and name = 'Magnum TM Double Duty Rake - Magnum Double Duty'; -- tier2
update products set name = 'Magnum™ General Purpose Broom' where sku = '72100' and name = 'Magnum TM Magnum TM Maximum Duty Broom General Purpose Broom'; -- tier2
update products set name = 'Magnum™ Monster Broom' where sku = '72150' and name = 'Magnum TM Monster Broom - Magnum Monster Broom'; -- tier2
update products set name = 'Magnum™ Straight Edge Squeegee - 24" (61 cm) Head' where sku = '72224' and name = 'Magnum Straight Magnum Lute Edge Squeegee - 24" (61 cm) Head'; -- tier2
update products set name = 'Magnum™ Straight Edge Squeegee - 36" (91 cm) Head' where sku = '72236' and name = 'Magnum Straight Magnum Lute Edge Squeegee - 36" (91 cm) Head'; -- tier2
update products set name = '3M™ Reusable Half Face Respirator - Medium' where sku = '75250' and name = '3M TM Reusable Half Particle Respirator Masks Face Respirator - Medium'; -- tier2
update products set name = 'Magnum™ Harvester Ball Picker - 3-Gang Unit' where sku = '85000' and name = '3-Gang Unit 5-Gang Unit'; -- tier2
update products set name = 'Magnum™ Harvester Ball Picker - 5-Gang Unit' where sku = '85100' and name = '3-Gang Unit 5-Gang Unit'; -- tier2
update products set name = 'Proximity Marker Set' where sku = 'SG-10710' and name = 'Proximity Marker - Proximity Marker Set'; -- tier2
update products set name = 'In-Ground Trash Can' where sku = 'SG-13110' and name = 'Ace Trash In-Ground Trash Can Container'; -- tier2

-- Verify: rows in backup vs products, and how many reviewed SKUs now carry the new name.
select (select count(*) from products) as products_rows,
       (select count(*) from products_backup_20261223_name_cleanup) as backup_rows;
select count(*) as reviewed_skus_with_new_name
from products p
join (values
    ('1012', '8 in. Hole Cutter - 8 in. (20 cm) Adapter Only (Blade, Piston and Hardware)'),
    ('1080', 'Core Buster Drag Mat II (5 panel x 3 panel)'),
    ('1092-99', 'AccuFix Repair Kit - Includes 4 replacement teeth'),
    ('13261', 'Green Edger - 3 Pack of Replacement Blades'),
    ('200-10', 'Ball Washer Repair Kit - Complete Kit'),
    ('525540', 'Ground Zero II'),
    ('625572', 'Trash Bag Frame - Brown'),
    ('625573', 'Plastic Liner (Not shown) - Brown'),
    ('692283', 'Square Club Washer - Black Panel/Brown Trim'),
    ('701-089', 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Bright Yellow'),
    ('702-089', 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Bright White'),
    ('703-089', 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - One Black Stripe (As shown) ($70.50 ea.)'),
    ('703-99', 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - One Custom Stripe (Minimum quantity of 18)'),
    ('704-089', 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Two Black Stripes (As shown) ($73.50 ea.)'),
    ('704-99', 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Two Custom Stripes (Minimum quantity of 18)'),
    ('705-089', 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Three Black Stripes (As shown) ($74.50 ea.)'),
    ('705-99', 'Aluminum/Fiberglass Tournament Flagsticks — 1 in. (3 cm) - Three Custom Stripes (Minimum quantity of 18)'),
    ('706-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright White'),
    ('706-079-1', 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright White'),
    ('706-079-2', 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright White'),
    ('707-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright Yellow'),
    ('707-079-1', 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright Yellow'),
    ('707-079-2', 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright Yellow'),
    ('708-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Black & White'),
    ('708-079-1', 'Prism Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Black & White Pin ($109.50 ea.)'),
    ('708-079-2', 'Vinyl-Covered Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Black & White ($86.50 ea.)'),
    ('709-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright Yellow with 30 in. (76 cm) Black Bottom'),
    ('710-99-2', 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Pink'),
    ('711-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - Bright White with 30 in. (76 cm) Black Bottom'),
    ('712-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Red & White'),
    ('713-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Green & White'),
    ('714-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Black & Yellow'),
    ('716-079', 'Tapered Fiberglass Tournament Flagsticks — 3/4 in. (2 cm) - British Stripe Blue & White'),
    ('720-059', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 3 Stripe Red & White ($23.25 ea.)'),
    ('720-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 3 Stripe Red & White'),
    ('720-10', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm)'),
    ('725-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Red & White'),
    ('727-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Blue & White'),
    ('730-059', 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White'),
    ('730-0759', 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White'),
    ('730-0759-1', 'Prism Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White'),
    ('730-0759-2', 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White'),
    ('730-0759-3', 'New Skinny Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White ($34.00 ea.)'),
    ('730-10', 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White'),
    ('730-12', 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White'),
    ('740-059', 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow'),
    ('740-0759', 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow'),
    ('740-0759-1', 'Prism Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow'),
    ('740-0759-2', 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow'),
    ('740-0759-3', 'New Skinny Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow ($34.00 ea.)'),
    ('740-10', 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow'),
    ('740-12', 'Solid Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow'),
    ('745-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow with 30 in. (76 cm) Black Bottom'),
    ('745-0759-1', 'Prism Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow with 30 in. (76 cm) Black Bottom ($81.00 ea.)'),
    ('745-0759-2', 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright Yellow with 30 in. (76 cm) Black Bottom ($50.00 ea.)'),
    ('745-10', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) ea.'),
    ('747-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Black & Yellow'),
    ('750-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 3 Stripe Black & White'),
    ('750-0759-1', 'Prism Fiberglass Flagsticks — 1/2 in. (1 cm) - Three Stripe Black & White ($82.25 ea.)'),
    ('750-10', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm)'),
    ('752-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Black & White'),
    ('752-0759-2', 'Vinyl-Covered Fiberglass Flagsticks — 1/2 in. (1 cm) - Two Stripe Black & White ($51.25 ea.)'),
    ('752-0759-3', 'New Skinny Fiberglass Flagsticks — 1/2 in. (1 cm) - 2 Stripe Black & White ($38.25 ea.)'),
    ('754-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - Bright White with 30 in. (76 cm) Black Bottom'),
    ('755-0759', 'Striped Regulation Fiberglass Flagsticks — 1/2 in. (1 cm) - 3 Stripe Green & White'),
    ('8334', 'Numbered Flags — 200 Denier - Tube-Style 10–18'),
    ('8623', 'Solid Sewn Checkered - Yellow & White'),
    ('9120', 'Tournament Wooden Practice Green Markers - Wood Practice Green Marker (Combine with any Jr. Flag from page 35)'),
    ('9120-2', 'Tournament Wooden Practice Green Markers - Cupless Wood Practice Green Marker (Combine with any Jr. Flag from page 35)'),
    ('9122', 'New Jr. Wooden Flagstick'),
    ('9124', 'Tournament Wooden Practice Green Markers - Custom Laser Engraved Wooden Knob Practice Green Marker (Minimum quantity of 9)'),
    ('01420', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01422', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01424', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01440', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01442', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01444', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01460', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01462', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01464', 'Premier™ Ball Washer With Decal (Single Ball)'),
    ('01525', 'Medalist™ Ball Washer (Single Ball) - Red'),
    ('01550', 'Medalist™ Ball Washer (Single Ball) - Green'),
    ('01570', 'Medalist™ Ball Washer (Single Ball) - Black'),
    ('01599', 'Medalist™ Ball Washer (Single Ball)'),
    ('04970', 'Chix® Washable Tee Towels Value Towel'),
    ('05371', 'Placement Flags'),
    ('08106', 'Green Line™ Fairway Sign - Ground Under Repair'),
    ('08798', 'Green Line™ Plastic Sign'),
    ('09158', 'Fairway Sign'),
    ('09310', 'PVC Distance Markers'),
    ('09320', 'PVC Distance Markers'),
    ('09330', 'PVC Distance Markers'),
    ('09340', 'PVC Distance Markers'),
    ('09350', 'PVC Distance Markers'),
    ('09610', 'Range Mate Club Washer'),
    ('10202', 'Green Line™ Arrow Sign'),
    ('10204', 'Green Line™ Arrow Sign'),
    ('10299', 'Green Line™ Arrow Sign'),
    ('10341', 'Green Line™ Information Sign'),
    ('10342', 'Green Line™ Information Sign'),
    ('10343', 'Green Line™ Information Sign'),
    ('10344', 'Green Line™ Information Sign'),
    ('10345', 'Green Line™ Information Sign'),
    ('10346', 'Green Line™ Information Sign'),
    ('10347', 'Green Line™ Information Sign'),
    ('10348', 'Green Line™ Information Sign'),
    ('10349', 'Green Line™ Information Sign'),
    ('11025', 'Rake Placement Decals'),
    ('11050', 'Rake Placement Decals'),
    ('11500', 'Duo-Rake'),
    ('11700', 'Tour Pro™ - Green'),
    ('11720', 'Tour Pro™ - Green'),
    ('11730', 'Tour Pro™'),
    ('11750', 'Tour Pro™ - Green'),
    ('11760', 'Tour Pro™ - Green'),
    ('11770', 'Tour Pro™ - Green'),
    ('11780', 'Tour Pro™'),
    ('11790', 'Tour Pro™ - Green'),
    ('11800', 'Tour Smooth™ II - Green'),
    ('11820', 'Tour Pro™'),
    ('11830', 'Tour Pro™ - Green'),
    ('11850', 'Tour Smooth™ II - Green'),
    ('11860', 'Tour Smooth™ II - Green'),
    ('11920', 'The Chief Bunker Rake'),
    ('12210', 'Tour Pro™ - Green'),
    ('12220', 'Tour Pro™ - Green'),
    ('12350', 'Tour-Lite™ Rakes - Yellow'),
    ('12375', 'Tour-Lite™ Rakes - Green'),
    ('12843', 'Litter Mate™ - Red'),
    ('12844', 'Litter Mate™ - Red'),
    ('12845', 'Litter Mate™'),
    ('12847', 'Litter Mate™'),
    ('12863', 'Litter Mate™ - Green'),
    ('12864', 'Litter Mate™ - Green'),
    ('12865', 'Litter Mate™'),
    ('12867', 'Litter Mate™'),
    ('12893', 'Litter Mate™ - Black'),
    ('12894', 'Litter Mate™ - Black'),
    ('12895', 'Litter Mate™'),
    ('12897', 'Litter Mate™'),
    ('12983', 'Litter Mate™'),
    ('12984', 'Litter Mate™'),
    ('12986', 'Litter Mate™'),
    ('12987', 'Litter Mate™ - x 1'),
    ('12988', 'Litter Mate™'),
    ('13025', 'Tapered Litter Caddie™'),
    ('13040', 'Tapered Litter Caddie™'),
    ('13043', 'Stainless Steel Litter Caddie™'),
    ('13050', 'Tapered Litter Caddie™'),
    ('13053', 'Stainless Steel Litter Caddie™'),
    ('13075', 'Tapered Litter Caddie™'),
    ('13078', 'Stainless Steel Litter Caddie™'),
    ('13080', 'Tapered Litter Caddie™'),
    ('13083', 'Stainless Steel Litter Caddie™'),
    ('13090', 'Caddie Covers™ - Black'),
    ('13095', 'Tapered Litter Caddie™'),
    ('13098', 'Stainless Steel Litter Caddie™'),
    ('13142', 'Tapered Litter Caddie™'),
    ('13152', 'Tapered Litter Caddie™'),
    ('13177', 'Tapered Litter Caddie™'),
    ('13190', 'Caddie Covers™'),
    ('13191', 'Caddie Covers™'),
    ('13197', 'Tapered Litter Caddie™'),
    ('13199', 'Stainless Steel Litter Caddie™'),
    ('13800', 'Tapered Litter Caddie™'),
    ('13950', 'Stainless Steel Litter Caddie™ - Red'),
    ('13953', 'Stainless Steel Litter Caddie™ - Red'),
    ('13975', 'Stainless Steel Litter Caddie™ - Green'),
    ('13978', 'Stainless Steel Litter Caddie™ - Green'),
    ('13995', 'Stainless Steel Litter Caddie™ - Black'),
    ('13998', 'Stainless Steel Litter Caddie™ - Black'),
    ('14000', 'Deluxe Scrusher® & Scrusher®'),
    ('14100', 'Deluxe Scrusher® & Scrusher®'),
    ('14102', 'Deluxe Scrusher® & Scrusher®'),
    ('14103', 'Deluxe Scrusher® & Scrusher®'),
    ('14106', 'Deluxe Scrusher® & Scrusher® - Asphalt Mounting Stake'),
    ('14124', 'Deluxe Scrusher® & Scrusher® - Turf Mounting Stake'),
    ('16101', 'PVC Penalty Markers - Removable - White'),
    ('16126', 'PVC Penalty Markers - Removable - Yellow'),
    ('16151', 'PVC Penalty Markers - Removable - Red'),
    ('16158', 'Driving Tool PVC Ground Anchors'),
    ('16200', 'PVC Penalty Markers - Removable - White'),
    ('16225', 'PVC Penalty Markers - Removable - Yellow'),
    ('16250', 'PVC Penalty Markers - Removable - Red'),
    ('17018', 'Premium Green Line™ Penalty Stakes'),
    ('17024', 'Premium Green Line™ Penalty Stakes - White'),
    ('17118', 'Premium Green Line™ Penalty Stakes'),
    ('17124', 'Premium Green Line™ Penalty Stakes - Yellow'),
    ('17218', 'Premium Green Line™ Penalty Stakes'),
    ('17224', 'Premium Green Line™ Penalty Stakes - Red'),
    ('17318', 'Premium Green Line™ Penalty Stakes'),
    ('17324', 'Premium Green Line™ Penalty Stakes - Blue'),
    ('18010', 'E-Zee™ White Hole Whitener System'),
    ('18222', 'St2000 Smart-Fit™ Cups'),
    ('18333', 'St2000 Smart-Fit™ Cups'),
    ('18333P', 'St2000 Smart-Fit™ Cups'),
    ('18338', 'Smart-Fit™ 360 Ferrule'),
    ('18444', 'St2000 Smart-Fit™ Cups - Hybrid ST2000 Cup'),
    ('18600P', 'Special Event Cup'),
    ('18802', 'Seed & Soil Bottle'),
    ('200360BK', 'Recycled Ice Igloo® Water Cooler Chest Container - Black'),
    ('200360BR', 'Recycled Ice Igloo® Water Cooler Chest Container - Brown'),
    ('200360GN', 'Recycled Ice Igloo® Water Cooler Chest Container - Green'),
    ('20532', 'Marker'),
    ('20533', 'Marker'),
    ('20534', 'Marker'),
    ('20535', 'Marker'),
    ('20536', 'Marker'),
    ('20537', 'Marker'),
    ('21200', 'Smart-Fit™ 360 Ferrule - Art Charge'),
    ('21300', 'Smart-Fit™ 360 Ferrule - Art Charge'),
    ('21802', 'Litter Mate™'),
    ('22570T', 'Sewn Checkered Flag'),
    ('22590T', 'Sewn Checkered Flag'),
    ('22690T', 'Sewn Checkered Flag'),
    ('24101T', 'Numbered Flag'),
    ('25000', 'Flagstick Caddie™'),
    ('25001', 'Flagstick Caddie™'),
    ('25002', 'Flagstick Caddie™'),
    ('25100', 'Flagstick Caddie™'),
    ('26100', 'Royaline™ Flagstick'),
    ('26102', 'Royaline™ Flagstick'),
    ('26103', 'Royaline™ Flagstick'),
    ('26104', 'Royaline™ Flagstick'),
    ('26105', 'Royaline™ Flagstick'),
    ('26106', 'Royaline™ Flagstick'),
    ('26107', 'Royaline™ Flagstick'),
    ('26108', 'Royaline™ Flagstick'),
    ('26110', 'Royaline™ Flagstick'),
    ('26111', 'Royaline™ Flagstick'),
    ('26112', 'Royaline™ Flagstick'),
    ('26114', 'Royaline™ Flagstick'),
    ('26115', 'Royaline™ Flagstick'),
    ('26120', 'Royaline™ Flagstick'),
    ('26121', 'Royaline™ Flagstick'),
    ('26130', 'Royaline™ Flagstick'),
    ('26133', 'Royaline™ Flagstick'),
    ('26134', 'Royaline™ Flagstick'),
    ('26140', 'Royaline™ Flagstick'),
    ('26141', 'Royaline™ Flagstick'),
    ('26150', 'Royaline™ Flagstick'),
    ('26151', 'Royaline™ Flagstick'),
    ('26301', 'Tournament Flagstick'),
    ('26302', 'Tournament Flagstick'),
    ('26303', 'Tournament Flagstick'),
    ('26304', 'Tournament Flagstick'),
    ('26305', 'Tournament Flagstick'),
    ('26306', 'Tournament Flagstick'),
    ('26311', 'Tournament Flagstick'),
    ('26314', 'Tournament Flagstick'),
    ('26316', 'Wood Grain Bunker Rake Handle'),
    ('26317', 'Wood Grain Bunker Rake Handle'),
    ('26319', 'Wood Grain Bunker Rake Handle'),
    ('26400', 'Tournament Flagstick'),
    ('26407', 'Tournament Flagstick'),
    ('26515', 'Smart-Fit™ 360 Ferrule'),
    ('26755', 'Easymark™ System'),
    ('26915', 'Royaline™ Flagstick - White/Red Stripe'),
    ('26995', 'Royaline™ Flagstick - White'),
    ('27200', 'Turf Doctor™ Greenskeeper Ball Mark Repair Tool'),
    ('27400', 'Magnum™ Spike Roller'),
    ('27410', 'Magnum™ Spike Roller'),
    ('27420', 'Magnum™ Spike Roller'),
    ('27430', 'Magnum™ Spike Roller'),
    ('27440', 'Magnum™ Spike Roller'),
    ('27500', 'Magnum™ Spike Roller'),
    ('29330', '8" (20.3 cm) Pro II Hole Cutter & Repair Tool'),
    ('29335', '8" (20.3 cm) Pro II Hole Cutter & Repair Tool'),
    ('29475', '2" (5 cm) Turf Levelawn™ Pro Plugger - Turf Plugger'),
    ('300600', 'Green Line™ Tee Sign'),
    ('300605', 'Green Line™ Tee Sign'),
    ('300650', 'Green Line™ Tee Sign'),
    ('300655', 'Green Line™ Tee Sign'),
    ('300700', 'Green Line™ Tee Sign'),
    ('300705', 'Green Line™ Tee Sign - Green/White*'),
    ('300750', 'Green Line™ Tee Sign'),
    ('300755', 'Green Line™ Tee Sign - Black/White*'),
    ('300800BK', 'Green Line™ Post - Black'),
    ('300800GN', 'Green Line™ Post'),
    ('37750', 'Eco-Step™ Rope And Chain Stakes - Green'),
    ('39125', 'Tradition™ Tee Console Kit 1 - Red'),
    ('39150', 'Tradition™ Tee Console Kit 1 - Green'),
    ('39170', 'Tradition™ Tee Console Kit 1 - Black'),
    ('39225', 'Tradition™ Tee Console Kit 1 - Red'),
    ('39250', 'Tradition™ Tee Console Kit 1 - Green'),
    ('39270', 'Tradition™ Tee Console Kit 1 - Black'),
    ('39325', 'Tradition™ Tee Console Kit 2 - Red'),
    ('39350', 'Tradition™ Tee Console Kit 2 - Green'),
    ('39370', 'Tradition™ Tee Console Kit 2 - Black'),
    ('39425', 'Tradition™ Tee Console Kit 2 - Red'),
    ('39450', 'Tradition™ Tee Console Kit 2 - Green'),
    ('39470', 'Tradition™ Tee Console Kit 2 - Black'),
    ('55100', 'Rust-Oleum® Striping Paint'),
    ('55101', 'Rust-Oleum® Striping Paint - White'),
    ('55103', 'Rust-Oleum® Striping Paint - Yellow'),
    ('55200', 'Rust-Oleum® Striping Paint'),
    ('55201', 'Rust-Oleum® Striping Paint'),
    ('55202', 'Rust-Oleum® Striping Paint'),
    ('55203', 'Rust-Oleum® Striping Paint'),
    ('55204', 'Rust-Oleum® Striping Paint - White'),
    ('55205', 'Rust-Oleum® Striping Paint - Yellow'),
    ('55500', 'E-Zee™ White Hole Whitener System - Starter Kit'),
    ('55700', 'E-Zee™ White Hole Whitener System - Case of Paint*'),
    ('71501', 'Structron Shovels'),
    ('71708', 'Magnum™ Spike Roller - 8" (20 cm) Head'),
    ('71716', 'Magnum™ Spike Roller - 16" (41 cm) Head'),
    ('74000', 'Magnum™ Tool Rack - 6 12" (31 cm)'),
    ('74100', 'Magnum™ Tool Rack - 24" (61 cm)'),
    ('75400', '3M™ Respirator Disposable Cartridges Spray Suits - White Large'),
    ('75450', '3M™ Respirator Disposable Cartridges Spray Suits'),
    ('85200', 'Magnum™ Jr. Harvester™ Ball Picker'),
    ('85400', 'Magnum™ Senior Harvester Ball Picker'),
    ('85500', 'In-Line Magnum™ Harvester Ball Picker'),
    ('SG-10200', 'Green Line™ Arrow Sign'),
    ('1001-19', 'Lever Action Hole Cutter - With Scalloped Blade, Inside Edge and Bubble Level'),
    ('1001-29', 'Lever Action Hole Cutter - With Scalloped Blade, Outside Edge and Bubble Level'),
    ('1001-39', 'Lever Action Hole Cutter - With Straight Blade, Inside Edge and Bubble Level'),
    ('1001-49', 'Lever Action Hole Cutter - With Straight Blade, Outside Edge and Bubble Level'),
    ('1002-19', 'Foot Extraction Hole Cutter - With Scalloped Blade, Inside Edge and Bubble Level'),
    ('1002-29', 'Foot Extraction Hole Cutter - With Scalloped Blade, Outside Edge and Bubble Level'),
    ('1002-39', 'Foot Extraction Hole Cutter - With Straight Blade, Inside Edge and Bubble Level'),
    ('1002-49', 'Foot Extraction Hole Cutter - With Straight Blade, Outside Edge and Bubble Level'),
    ('1005', '8 in. (20 cm) Hole Cutter (Complete)'),
    ('1006-1', 'HiO XACT™ with Inside Sharpened Blade'),
    ('1006-2', 'HiO XACT™ with Outside Sharpened Blade'),
    ('1007-01', 'Hole Cutter Blade, 7 1/2 in. (19 cm) Plain - Inside Sharpened Edge'),
    ('1007-02', 'Hole Cutter Blade, 7 1/2 in. (19 cm) Plain - Outside Sharpened Edge'),
    ('1008-01', 'Hole Cutter Blade, 7 1/2 in. (19 cm) Scalloped - Inside Sharpened Edge'),
    ('1008-02', 'Hole Cutter Blade, 7 1/2 in. (19 cm) Scalloped - Outside Sharpened Edge'),
    ('1010-01', 'HiO XACT™ Inside Sharpened Replacement Blade'),
    ('1010-02', 'HiO XACT™ Outside Sharpened Replacement Blade'),
    ('1033-1', 'HiO XACT™ Depth Gauge'),
    ('1033-2', 'HiO XACT™ Docking Station (fits all hole cutters)'),
    ('11618-25', 'OB Marker - 18 in. (46 cm) White ($12.75 ea.)'),
    ('11620-25', 'OB Marker - 24 in. (61 cm) White ($14.25 ea.)'),
    ('11623-25', 'OB Marker - 34 in. (86 cm) White ($15.25 ea.)'),
    ('13256', '12 in. (31 cm) Star Spiker with 54 in. (1.4 m) bent Orange Powder-coated Aluminum Handle'),
    ('13260', 'Accuform Green Edger'),
    ('13280', 'AccuTrim Drive Tool'),
    ('13280-1', 'AccuTrim 7.75” Cutting Head'),
    ('13280-2', 'AccuTrim 7.25” Cutting Head'),
    ('13280-3', 'AccuTrim 6.90” Cutting Head'),
    ('13280-4', 'AccuTrim 5.00” Cutting Head'),
    ('321-3', 'Portable base spike (sold separately) Set of 3'),
    ('3657', 'Igloo Water Cooler, 10 gal. (38 liter) Hunter Green'),
    ('3667', 'Igloo Water Cooler, 5 gal. (19 liter) Hunter Green'),
    ('500102', '2 in. (5 cm) Plug Stacker'),
    ('500103', '3 in. (8 cm) Plug Stacker'),
    ('501104', '7 in. (18 cm) Square Plugger, Cuts 3 in. (8 cm) Deep Plug'),
    ('502105', '5 in. (13 cm) Hex-Plugger, Cuts 2 in. (5 cm) Deep Plug'),
    ('502107', '7 in. (18 cm) Hex-Plugger, Cuts 2 in. (5 cm) Deep Plug'),
    ('502108', '7 in. (18 cm) Hex-Plugger, Cuts 3 in. (8 cm) Deep Plug'),
    ('502119', '9 in. (23 cm) Adjustable Hex-Plugger, Cuts 2 in. to 5 in. (5 cm to 13 cm) Deep Plug'),
    ('510212', 'Sod Stripper with 2 in. (5 cm) Blade'),
    ('510213', 'Sod Stripper with 3 in. (8 cm) Blade'),
    ('510215', 'Sod Stripper with 5 in. (13 cm) Blade'),
    ('510217', 'Sod Stripper with 7 in. (18 cm) Blade'),
    ('510218', 'Sod Stripper with 7 in. x 2 in. (18 cm x 5 cm) Deep Cut Blade'),
    ('510220', 'Sod Stripper Combo with 2 in., 3 in., 5 in. and 7 in. (5 cm, 8 cm, 13 cm and 18 cm) Blades – Best Value'),
    ('510221', 'Sod Stripper Combo with 4 Blades plus 7 in. x 2 in. (18 cm x 5 cm) Deep Cut Blade – Best Value'),
    ('530545', 'Quickcut Irrigation Head Trimmer with 7 in. (18 cm) Fixed Blade'),
    ('530546', 'Quickcut Irrigation Head Trimmer with 7 1/2 in. (19 cm) Fixed Blade'),
    ('530547', 'Quickcut Irrigation Head Trimmer with Short Adjustable Serrated Blade'),
    ('530548', 'Quickcut Irrigation Head Trimmer with Long Adjustable Serrated Blade'),
    ('543564', '13 in. (33 cm) Quick Seed'),
    ('625500', 'Round Trash Container - 10-Gallon - Black'),
    ('625502', 'Round Trash Container - 10-Gallon - Brown'),
    ('625504', 'Round Trash Container - 10-Gallon - Green'),
    ('625520', 'Round Trash Container - 20-Gallon - Black'),
    ('625522', 'Round Trash Container - 20-Gallon - Brown'),
    ('625524', 'Round Trash Container - 20-Gallon - Green'),
    ('692200', 'Folding Bag Stand - No Cup Holder - Black'),
    ('692201', 'Folding Bag Stand - No Cup Holder - Black & Brown'),
    ('692202', 'Folding Bag Stand - No Cup Holder - Brown'),
    ('692203', 'Folding Bag Stand - No Cup Holder - Black & Green'),
    ('692204', 'Folding Bag Stand - No Cup Holder - Green'),
    ('692205', 'Folding Bag Stand - No Cup Holder - Brown & Green'),
    ('692210', 'Folding Bag Stand - Cup Holder - Black'),
    ('692211', 'Folding Bag Stand - Cup Holder - Black & Brown'),
    ('692212', 'Folding Bag Stand - Cup Holder - Brown'),
    ('692213', 'Folding Bag Stand - Cup Holder - Black & Green'),
    ('692214', 'Folding Bag Stand - Cup Holder - Green'),
    ('692215', 'Folding Bag Stand - Cup Holder - Brown & Green'),
    ('692270-1', 'Round Club Washer - Replacement Brush, Each Side'),
    ('8102', 'Solid-Color Flags — 200 Denier - Red - Tube-Style'),
    ('8112', 'Solid-Color Flags — 200 Denier - White - Tube-Style'),
    ('8122', 'Solid-Color Flags — 200 Denier - Blue - Tube-Style'),
    ('8126', 'Solid-Color Flags — 200 Denier - Color Flag Set (3 Red, 3 White, 3 Blue) - Tube-Style'),
    ('8132', 'Solid-Color Flags — 200 Denier - Yellow - Tube-Style'),
    ('8142', 'Solid-Color Flags — 200 Denier - Orange - Tube-Style'),
    ('8162', 'Solid-Color Flags — 200 Denier - Green - Tube-Style'),
    ('8164', 'Solid-Color Flags — 200 Denier - Pink - Tube-Style'),
    ('9113-9', 'Tournament Jr. Marker/Flag Sets - Black & White Flagstick with Black & White Flag'),
    ('9121', 'Tournament Wooden Practice Green Markers - Wooden Knob Practice Green Marker (Permanently fixed knob makes a flag unnecessary)'),
    ('9121-2', 'Tournament Wooden Practice Green Markers - Cupless Wooden Knob Practice Green Marker (Permanently fixed knob makes a flag unnecessary)'),
    ('9124-2', 'Custom Laser Engraved Cupless Wooden Knob Practice Green Marker (Minimum quantity of 9)'),
    ('9195-29', 'Cupless Jr. Flagstick Marker/Flag Sets - Black & Yellow Flagstick with Black & Yellow Flag'),
    ('925', '8 in. (20 cm) Big Cup'),
    ('9251', 'Jr. Flags Numbered — 200 Denier - White on Red 1–9'),
    ('9261', 'Jr. Flags Numbered — 200 Denier - Red on White 1–9'),
    ('9281', 'Jr. Flags Numbered — 200 Denier - Black on Yellow 1–9'),
    ('9400', 'Jr. Flags Solid — 400 Denier - Red'),
    ('9401', 'Jr. Flags Solid — 400 Denier - White'),
    ('9402', 'Jr. Flags Solid — 400 Denier - Blue'),
    ('9403', 'Jr. Flags Solid — 400 Denier - Yellow'),
    ('974-10', 'Protect Bunker Rake Handles, Handle Decals And Grips - Rubber Grips, sold in sets of 10 (not shown)'),
    ('PA-10710', 'Sure Putt Practice Green System (includes Hole Cutter, 3 Cups and Cup Puller)'),
    ('05200', 'Steel Marker - Red'),
    ('05201', 'Steel Marker - White'),
    ('05202', 'Steel Marker - Blue'),
    ('05203', 'Steel Marker - Yellow'),
    ('05205', 'Steel Marker - Black'),
    ('05250', 'Plain Dimple-T Marker - Red'),
    ('05251', 'Plain Dimple-T Marker - White'),
    ('05252', 'Plain Dimple-T Marker - Blue'),
    ('05253', 'Plain Dimple-T Marker - Yellow'),
    ('05255', 'Plain Dimple-T Marker - Black'),
    ('05256', 'Plain Dimple-T Marker - Silver'),
    ('05257', 'Plain Dimple-T Marker - Gold'),
    ('05258', 'Plain Dimple-T Marker - Orange'),
    ('05259', 'Plain Dimple-T Marker - Green'),
    ('05610', 'Timber Tee Marker - Red'),
    ('05611', 'Timber Tee Marker - White'),
    ('05612', 'Timber Tee Marker - Blue'),
    ('05613', 'Timber Tee Marker - Yellow'),
    ('05614', 'Timber Tee Marker - Black'),
    ('05615', 'Timber Tee Marker - Gold'),
    ('05616', 'Timber Tee Marker - Orange'),
    ('05617', 'Timber Tee Marker - Green'),
    ('05618', 'Timber Tee Marker - Purple'),
    ('05619', 'Timber Tee Marker with Custom Decal - Custom'),
    ('05700', 'Crown Aluminum Marker - Red'),
    ('05701', 'Crown Aluminum Marker - White'),
    ('05702', 'Crown Aluminum Marker - Blue'),
    ('05703', 'Crown Aluminum Marker - Yellow'),
    ('05705', 'Crown Aluminum Marker - Black'),
    ('05709', 'Crown Aluminum Marker - Green'),
    ('05710', 'Crown Aluminum Marker - Pink'),
    ('09200', 'Steel Fairway Distance Marker - Red'),
    ('09201', 'Steel Fairway Distance Marker - White'),
    ('09202', 'Steel Fairway Distance Marker - Blue'),
    ('09203', 'Steel Fairway Distance Marker - Yellow'),
    ('100600BK', 'Recycled Dimple-T Broken Tee Caddie - Black'),
    ('100600BR', 'Recycled Dimple-T Broken Tee Caddie - Brown'),
    ('100600GN', 'Recycled Dimple-T Broken Tee Caddie - Green'),
    ('10330', 'Aluminum Erasable Information Sign'),
    ('13850', 'Litter Caddie™ Liner - Black'),
    ('13870', 'Litter Caddie™ Liner - Black'),
    ('14050', 'Deluxe Scrusher® Handle'),
    ('14252', 'Duo-Kleener™ - Replacement Brush'),
    ('14750', 'Spike Kleener™ Deluxe Compressed Air Shoe Cleaner - Black'),
    ('14950', 'Vertical Post Mount with Brush'),
    ('16700', 'Recycled Plastic PVC Penalty Markers - Removable with Spikes - White'),
    ('16725', 'Recycled Plastic PVC Penalty Markers - Removable with Spikes - Yellow'),
    ('16750', 'Recycled Plastic PVC Penalty Markers - Removable with Spikes - Red'),
    ('16775', 'Recycled Plastic PVC Penalty Markers - Removable with Spikes - Blue'),
    ('18410', 'MagnaTech™ Budget Cup'),
    ('18418', 'MagnaTech™ Budget Cup - Set of 18 Cups + 1 Cup Setter'),
    ('19000', 'Oak Broken Tee Caddie - Black - (White decal)'),
    ('19015', 'Oak Broken Tee Caddie - Yellow - (Black decal)'),
    ('19025', 'Oak Broken Tee Caddie - Red - (White decal)'),
    ('19050', 'Oak Broken Tee Caddie - Green - (White decal)'),
    ('19075', 'Oak Broken Tee Caddie - Blue - (White decal)'),
    ('19085', 'Oak Broken Tee Caddie - Orange - (White decal)'),
    ('19095', 'Oak Broken Tee Caddie - White - (Black decal)'),
    ('200100BK', '5-Gallon (19 L) Recycled Round Trash Container - Black'),
    ('200100BR', '5-Gallon (19 L) Recycled Round Trash Container - Brown'),
    ('200100GN', '5-Gallon (19 L) Recycled Round Trash Container - Green'),
    ('200180BK', 'Recycled Round Trash Container - 20-Gallon (76 L) - Black'),
    ('200180BR', 'Recycled Round Trash Container - 20-Gallon (76 L) - Brown'),
    ('200180GN', 'Recycled Round Trash Container - 20-Gallon (76 L) - Green'),
    ('200190BK', 'Recycled Round Trash Container - 32-Gallon (121 L) - Black'),
    ('200190BR', 'Recycled Round Trash Container - 32-Gallon (121 L) - Brown'),
    ('200190GN', 'Recycled Round Trash Container - 32-Gallon (121 L) - Green'),
    ('200320BK', 'Open Base Water Station - Black'),
    ('200320BR', 'Open Base Water Station - Brown'),
    ('200320GN', 'Open Base Water Station - Green'),
    ('200340BK', 'Tripod Water Station - Black'),
    ('200340BR', 'Tripod Water Station - Brown'),
    ('200340GN', 'Tripod Water Station - Green'),
    ('20430', 'Timber Tee Marker - Decal Only - Red'),
    ('20431', 'Timber Tee Marker - Decal Only - White'),
    ('20432', 'Timber Tee Marker - Decal Only - Blue'),
    ('20433', 'Timber Tee Marker - Decal Only - Yellow'),
    ('20434', 'Timber Tee Marker - Decal Only - Black'),
    ('20435', 'Timber Tee Marker - Decal Only - Gold'),
    ('20436', 'Timber Tee Marker - Decal Only - Orange'),
    ('20437', 'Timber Tee Marker - Decal Only - Green'),
    ('20438', 'Timber Tee Marker - Decal Only - Purple'),
    ('20439', 'Timber Tee Marker - Custom Decal Only'),
    ('21300GL', 'Green Line Logo Charge* NET'),
    ('21375', 'Double-Sided Screen Print NET'),
    ('22010', 'Range Flags - Plain Flags (Each) - Red'),
    ('22020', 'Range Flags - Plain Flags (Each) - White'),
    ('22030', 'Range Flags - Plain Flags (Each) - Yellow'),
    ('22040', 'Range Flags - Plain Flags (Each) - Orange'),
    ('22050', 'Range Flags - Plain Flags (Each) - Medium Blue'),
    ('22060', 'Range Flags - Plain Flags (Each) - Green'),
    ('22070', 'Range Flags - Plain Flags (Each) - Black'),
    ('22115', 'Range Flags - Numbered Flags (Set of 5) - White'),
    ('22116', 'Range Flags - Numbered Flags (Set of 5) - Red'),
    ('25752', 'Customized Dye-Sublimated Flags - 200 Denier Polyester*'),
    ('25852', 'Customized Dye-Sublimated Flags - Heavy-Weave Polyester'),
    ('26750', 'Easymark™ w/ Rod**'),
    ('28000', 'Turfmaster Hole Cutter'),
    ('28002', 'Turfmaster Hole Cutter - Replacement Blades'),
    ('28102', 'Hole Cutter - Rubber Mallet'),
    ('28350', 'Holemaster™ Hole Cutter'),
    ('28352', 'Holemaster™ Hole Cutter - Replacement Blade'),
    ('28700', 'Pro II Hole Cutter - 4¼" (10.8 cm) Straight Shell (sharpened inside)'),
    ('28775', 'Pro II Hole Cutter - 6" (15.2 cm) Straight Shell'),
    ('28777', 'Diamond Laser Cut Replacement Shell - 6" (15.2 cm) Straight Shell (sharpened inside, Pro II only)'),
    ('28785', 'Pro II Hole Cutter - 8" (20.3 cm) Straight Shell (sharpened inside)'),
    ('28787', 'Diamond Laser Cut Replacement Shell - 8" (20.3 cm) Straight Shell (sharpened inside, Pro II only)'),
    ('28800', 'Pro II Hole Cutter - 4¼" (10.8 cm) Scalloped Shell (sharpened inside)'),
    ('28801', 'Pro II Hole Cutter - 4¼" (10.8 cm) Scalloped Shell (sharpened outside)'),
    ('28927', 'Diamond Laser Cut Replacement Shell - 4¼" (10.8 cm) Straight Shell (sharpened inside)'),
    ('28952', 'Diamond Laser Cut Replacement Shell - 4¼" (10.8 cm) Scalloped Shell (sharpened inside)'),
    ('28953', 'Diamond Laser Cut Replacement Shell - 4¼" (10.8 cm) Scalloped Shell (sharpened outside)'),
    ('28960', 'Magnum™ Hole Cutter - 4¼" (10.8 cm) Straight Shell (sharpened inside)'),
    ('28970', 'Magnum™ Hole Cutter - 4¼" (10.8 cm) Scalloped Shell (sharpened inside)'),
    ('28980', 'Magnum™ Hole Cutter - 4¼" (10.8 cm) Scalloped Shell (sharpened outside)'),
    ('28990', 'Diamond Laser Cut Replacement Shell - 4¼" (10.8 cm) Scalloped Shell (sharpened inside, for side mounted hole cutters)'),
    ('29060', 'Hammerstrike Hole Cutter w/ Straight Shell'),
    ('29601', 'Irrigation Head Trimmer - Replacement Blade'),
    ('29900', 'Heavy-Duty Irrigation Head Trimmer - Handle Only'),
    ('29905', 'Heavy-Duty Irrigation Head Trimmer - 5" (12.7 cm) Head'),
    ('29906', 'Heavy-Duty Irrigation Head Trimmer - 6" (15.2 cm) Head'),
    ('29907', 'Heavy-Duty Irrigation Head Trimmer - 7" (17.8 cm) Head'),
    ('29908', 'Heavy-Duty Irrigation Head Trimmer - 8" (20.3 cm) Head'),
    ('29909', 'Heavy-Duty Irrigation Head Trimmer - 9" (22.9 cm) Head'),
    ('29910', 'Heavy-Duty Irrigation Head Trimmer - 10" (25.4 cm) Head'),
    ('29911', 'Heavy-Duty Irrigation Head Trimmer - 11" (27.9 cm) Head'),
    ('36156B', 'Console Mount Duo-Kleener™ with Brush'),
    ('36650', 'Duo-Kleener™ Stand'),
    ('36800', 'Bag Caddie™ - Black'),
    ('37300', 'Easymark™ II*'),
    ('37850', 'Recycled Plastic Rope Stakes - 12" (30 cm) Square with Spike - Green'),
    ('37875', 'Recycled Plastic Rope Stakes - 12" (30 cm) Square with Spike - Black'),
    ('37950', 'Recycled Plastic Rope Stakes - 24" (61 cm) Square with Spike - Green'),
    ('37975', 'Recycled Plastic Rope Stakes - 24" (61 cm) Square with Spike - Black'),
    ('38050', 'Recycled Plastic Rope Stakes - 18" (46 cm) Square with Spike - Green'),
    ('38075', 'Recycled Plastic Rope Stakes - 18" (46 cm) Square with Spike - Black'),
    ('38160', 'Recycled Plastic Rope Stakes - 12" (30 cm) Round with Spike - Green'),
    ('38260', 'Recycled Plastic Rope Stakes - 24" (61 cm) Round with Spike - Green'),
    ('38360', 'Recycled Plastic Rope Stakes - 18" (46 cm) Round with Spike - Green'),
    ('42012', 'Green Line™ Premium Rope Stakes - 12" (30 cm) Square with Spike - Green'),
    ('42018', 'Green Line™ Premium Rope Stakes - 18" (46 cm) Square with Spike - Green'),
    ('42024', 'Green Line™ Premium Rope Stakes - 24" (61 cm) Square with Spike - Green'),
    ('42112', 'Green Line™ Premium Rope Stakes - 12" (30 cm) Square with Spike - Black'),
    ('42118', 'Green Line™ Premium Rope Stakes - 18" (46 cm) Square with Spike - Black'),
    ('42124', 'Green Line™ Premium Rope Stakes - 24" (61 cm) Square with Spike - Black'),
    ('45700', 'Cooler Cover Lock w/ Padlock'),
    ('500009', 'Signature Tilted Tee Marker'),
    ('52000', 'Drag Brush Only'),
    ('52013', 'Drag Brush - Single Replacement Brush'),
    ('52050', 'Drag Brush Extension - Set of 2'),
    ('52063', 'Drag Brush Extension - Single Replacement Brush'),
    ('53060', 'Coco Fiber Drag Mop'),
    ('55600', 'E-Zee™ White Tool'),
    ('71124', 'Magnum™ Maintenance Rake (Straight Tooth) - 24" (61 cm) Head'),
    ('71130', 'Magnum™ Maintenance Rake (Straight Tooth) - 30" (76 cm) Head'),
    ('71136', 'Magnum™ Maintenance Rake (Straight Tooth) - 36" (91 cm) Head'),
    ('71142', 'Magnum™ Maintenance Rake (Straight Tooth) - 42" (107 cm) Head'),
    ('71836', 'Magnum™ Double Duty Rake'),
    ('72100', 'Magnum™ General Purpose Broom'),
    ('72150', 'Magnum™ Monster Broom'),
    ('72224', 'Magnum™ Straight Edge Squeegee - 24" (61 cm) Head'),
    ('72236', 'Magnum™ Straight Edge Squeegee - 36" (91 cm) Head'),
    ('75250', '3M™ Reusable Half Face Respirator - Medium'),
    ('85000', 'Magnum™ Harvester Ball Picker - 3-Gang Unit'),
    ('85100', 'Magnum™ Harvester Ball Picker - 5-Gang Unit'),
    ('SG-10710', 'Proximity Marker Set'),
    ('SG-13110', 'In-Ground Trash Can')
) as v(sku, new_name) on v.sku = p.sku and p.name = v.new_name;
-- Expected reviewed_skus_with_new_name = 574 (less any rows whose live name differed from old_name).

commit;
