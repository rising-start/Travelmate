export function navigateTo(lng, lat, name) {
  const encoded = encodeURIComponent(name || '');
  const url =
    lng && lat
      ? `https://uri.amap.com/navigation?to=${lng},${lat},${encoded}&mode=car&callnative=1`
      : `https://uri.amap.com/search?keyword=${encoded}&callnative=1`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export function callPhone(tel) {
  if (tel) {
    window.location.href = `tel:${tel}`;
  }
}
