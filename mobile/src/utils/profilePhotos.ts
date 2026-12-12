type ProfileImageSource = number | { uri: string };

const MALE_DEFAULT = require('../../assets/default-profile-male.png');
const FEMALE_DEFAULT = require('../../assets/default-profile-female.png');
const GENERIC_DEFAULT = require('../../assets/default-profile.jpg');

export function defaultProfileImage(gender?: string | null): ProfileImageSource {
  const normalized = String(gender || '').trim().toLowerCase();
  if (normalized === 'man' || normalized === 'male' || normalized === 'm') return MALE_DEFAULT;
  if (normalized === 'woman' || normalized === 'female' || normalized === 'f') return FEMALE_DEFAULT;
  return GENERIC_DEFAULT;
}

export function isDefaultProfilePhoto(photo: string | null | undefined): boolean {
  const uri = String(photo || '').trim();
  return /\/profile-defaults\/(?:man|woman|default)\.(?:jpg|png)(?:[?#].*)?$/i.test(uri)
    || /\/placeholder-[^/?#]+\.jpg(?:[?#].*)?$/i.test(uri)
    || /\/storage\/placeholders\/(?:man|woman|default)\.(?:jpg|png)(?:[?#].*)?$/i.test(uri);
}

export function profileImageSource(
  photo: string | null | undefined,
  gender?: string | null,
): ProfileImageSource {
  const uri = String(photo || '').trim();
  if (isDefaultProfilePhoto(uri)) {
    return defaultProfileImage(gender);
  }
  return uri ? { uri } : defaultProfileImage(gender);
}
