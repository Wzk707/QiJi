import { CAMPUS_LOCATIONS, CAMPUS_PLACES, campusPlace, type CampusLocation, type CampusPlaceId } from "@/types/api";

const zones = [
  { id: "central", label: "林庐 / 渭庄" },
  { id: "east", label: "东区" },
] as const;

interface CampusLocationFieldsProps {
  location: CampusLocation | "";
  placeId?: CampusPlaceId;
  onLocation: (location: CampusLocation | "", placeId?: CampusPlaceId) => void;
}

export function CampusLocationFields({ location, placeId, onLocation }: CampusLocationFieldsProps) {
  function choose(value: string) {
    const place = campusPlace(value);
    if (place) {
      onLocation(place.location, place.id);
      return;
    }
    onLocation(CAMPUS_LOCATIONS.find((category) => value === `category:${category}`) ?? "");
  }

  return (
    <section className="campus-panel min-w-0 space-y-4 p-4 sm:p-6" aria-labelledby="publish-location-title">
      <h2 id="publish-location-title" className="text-xl font-semibold">地点和时间</h2>
      <div className="grid gap-1.5">
        <label htmlFor="publish-place" className="text-sm font-semibold">遗失或拾到地点</label>
        <select id="publish-place" name="place" className="campus-control w-full" required
          value={placeId ?? (location ? `category:${location}` : "")}
          onChange={(event) => choose(event.target.value)}>
          <option value="" disabled>选择地标或大致地点</option>
          {zones.map((zone) => (
            <optgroup key={zone.id} label={zone.label}>
              {CAMPUS_PLACES.filter((place) => place.zone === zone.id).map((place) => (
                <option value={place.id} key={place.id}>{place.label}</option>
              ))}
            </optgroup>
          ))}
          <optgroup label="只知道大致地点">
            {CAMPUS_LOCATIONS.map((category) => (
              <option key={category} value={`category:${category}`}>{category}</option>
            ))}
          </optgroup>
        </select>
      </div>
      <label className="grid gap-1.5 text-sm font-semibold">
        具体位置（可选）
        <input name="locationDetail" maxLength={100} className="campus-control" placeholder="例如：图书馆二楼自习区" />
      </label>
      <label className="grid gap-1.5 text-sm font-semibold">
        遗失或拾到时间（可选）
        <input className="campus-control w-full" type="datetime-local" name="occurredAt" />
      </label>
    </section>
  );
}
