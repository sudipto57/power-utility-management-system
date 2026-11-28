import { useEffect, useState } from 'react';
import { getCustomerPhoto } from '../../api/customers';
import { initials } from '../../utils/format';

// Pictures that were already loaded: "customer id:time of the last change" -> data URL.
// When a picture changes, its time changes too, so the new picture is loaded.
const loadedPhotos = new Map();

/**
 * Small round picture for the customer list: the profile picture, or the initials.
 * customer = a row from GET /api/customers ({ id, full_name, photo_updated_at }).
 * Only rows that have a picture load it, one small request each.
 */
export default function CustomerAvatar({ customer }) {
  const key = customer.photo_updated_at ? `${customer.id}:${customer.photo_updated_at}` : null;
  const [, setLoadedKey] = useState(null); // only used to show the picture once it has arrived
  const photo = key ? loadedPhotos.get(key) : null;

  useEffect(() => {
    if (!key || loadedPhotos.has(key)) return undefined;
    let active = true;
    getCustomerPhoto(customer.id)
      .then((result) => {
        loadedPhotos.set(key, result.photo);
        if (active) setLoadedKey(key);
      })
      .catch(() => {}); // no picture: the initials stay
    return () => {
      active = false;
    };
  }, [key, customer.id]);

  if (photo) {
    return (
      <img
        src={photo}
        alt={`Profile picture of ${customer.full_name}`}
        className="keep-dark h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-sand-200"
      />
    );
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sand-800 to-sand-950 text-xs font-bold text-amber-300">
      {initials(customer.full_name)}
    </span>
  );
}
