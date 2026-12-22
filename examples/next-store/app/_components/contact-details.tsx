// The support address, hours and postal address, shared by /about and /contact.
import { site } from '../site';

export function ContactDetails() {
  return (
    <>
      <p>
        Support: <a href={`mailto:${site.email}`}>{site.email}</a>, Monday to
        Friday, 9:00 to 17:00.
      </p>
      <address>
        {site.name}
        <br />
        {site.address.street}
        <br />
        {site.address.locality}, {site.address.region} {site.address.postalCode}
        <br />
        {site.address.country}
      </address>
    </>
  );
}
