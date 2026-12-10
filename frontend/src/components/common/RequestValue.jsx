import PhoneNumber from './PhoneNumber';

/**
 * The old or new value of a profile change request. A phone number is written as +880 1712-345678.
 * <RequestValue field={request.field} value={request.new_value} />
 */
export default function RequestValue({ field, value }) {
  if (!value) return '—';
  return field === 'phone' ? <PhoneNumber value={value} /> : value;
}
