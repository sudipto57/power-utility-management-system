import useFetch from '../../hooks/useFetch';
import { formatPhone, loadCountries } from '../../utils/phone';

/**
 * Shows a saved phone number the way the whole website writes it: +880 1712-345678
 * (a space after the country code, a dash after the first four digits).
 * <PhoneNumber value={customer.phone} />
 */
export default function PhoneNumber({ value }) {
  const { data: countries } = useFetch(loadCountries, []); // the country codes (loaded once per visit)
  if (!value) return '-';
  return <span className="whitespace-nowrap">{formatPhone(value, countries || undefined)}</span>;
}
