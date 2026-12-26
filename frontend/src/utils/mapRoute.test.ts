// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import leaflet from 'leaflet';
import {
  imagePin,
  cachedImagePin,
  getRouteColor,
  addCasedRoutePolyline,
  bindMarkerActivation,
} from './mapRoute';

describe('mapRoute - imagePin and cachedImagePin', () => {
  it('creates an L.DivIcon with thumbnail image and fallback', () => {
    const icon = imagePin('https://example.com/test.jpg', '#9141ac', false);
    expect(icon).toBeDefined();
    expect(icon.options.className).toBe('photo-marker-pin');
    expect(icon.options.iconSize).toEqual([42, 42]);
    expect(icon.options.iconAnchor).toEqual([21, 42]);

    const html = icon.options.html as string;
    expect(html).toContain('src="https://example.com/test.jpg"');
    expect(html).toContain('🖼️');
    expect(html).toContain('background:#9141ac');
    expect(html).not.toContain('photo-map-pin--large');
  });

  it('creates large variant when large=true', () => {
    const icon = imagePin('https://example.com/test.jpg', '#9141ac', true);
    expect(icon.options.iconSize).toEqual([56, 56]);
    expect(icon.options.iconAnchor).toEqual([28, 56]);

    const html = icon.options.html as string;
    expect(html).toContain('photo-map-pin--large');
  });

  it('escapes special characters in image URL', () => {
    const unsafeUrl = 'https://example.com/photo"with<quotes>&amp.jpg';
    const icon = imagePin(unsafeUrl, '#9141ac', false);
    const html = icon.options.html as string;
    expect(html).toContain('src="https://example.com/photo&quot;with&lt;quotes&gt;&amp;amp.jpg"');
    expect(html).not.toContain('photo"with');
  });

  it('renders dateBadge when provided', () => {
    const iconWithBadge = imagePin('https://example.com/pic.jpg', '#9141ac', false, '15.07.');
    const html = iconWithBadge.options.html as string;
    expect(html).toContain('<span class="photo-pin-date-badge">15.07.</span>');

    const iconWithoutBadge = imagePin('https://example.com/pic.jpg', '#9141ac', false);
    const htmlWithout = iconWithoutBadge.options.html as string;
    expect(htmlWithout).not.toContain('photo-pin-date-badge');
  });

  it('caches icons correctly in cachedImagePin including dateBadge', () => {
    const icon1 = cachedImagePin('https://example.com/pic.jpg', '#9141ac', false);
    const icon2 = cachedImagePin('https://example.com/pic.jpg', '#9141ac', false);
    expect(icon1).toBe(icon2);

    const iconLarge = cachedImagePin('https://example.com/pic.jpg', '#9141ac', true);
    expect(iconLarge).not.toBe(icon1);

    const iconWithBadge = cachedImagePin('https://example.com/pic.jpg', '#9141ac', false, '15.07.');
    expect(iconWithBadge).not.toBe(icon1);

    const iconWithBadge2 = cachedImagePin(
      'https://example.com/pic.jpg',
      '#9141ac',
      false,
      '15.07.'
    );
    expect(iconWithBadge2).toBe(iconWithBadge);

    const iconOtherUrl = cachedImagePin('https://example.com/other.jpg', '#9141ac', false);
    expect(iconOtherUrl).not.toBe(icon1);
  });
});

describe('mapRoute - getRouteColor and addCasedRoutePolyline', () => {
  it('returns distinct high-contrast colors per transport mode without OSM orange tones', () => {
    expect(getRouteColor('Auto')).toBe('#3b82f6');
    expect(getRouteColor(null, 'driving-car')).toBe('#3b82f6');

    expect(getRouteColor('Fahrrad')).toBe('#10b981');
    expect(getRouteColor(null, 'cycling-regular')).toBe('#10b981');

    expect(getRouteColor('zu Fuß')).toBe('#a855f7');
    expect(getRouteColor(null, 'foot-walking')).toBe('#a855f7');

    expect(getRouteColor()).toBe('#06b6d4');
    expect(getRouteColor('ÖPNV')).toBe('#06b6d4');
  });

  it('prioritizes routingProfile over transportType and normalizes transport names', () => {
    expect(getRouteColor('Zu Fuß')).toBe('#a855f7');
    expect(getRouteColor(' zu fuss ')).toBe('#a855f7');
    expect(getRouteColor('fahrrad')).toBe('#10b981');
    expect(getRouteColor('auto')).toBe('#3b82f6');

    expect(getRouteColor('Fahrrad', 'foot-walking')).toBe('#a855f7');
    expect(getRouteColor('zu Fuß', 'driving-car')).toBe('#3b82f6');
    expect(getRouteColor('Auto', 'cycling-regular')).toBe('#10b981');
  });

  it('uses default solid options when optional parameters are omitted', () => {
    const layer = leaflet.layerGroup();
    const mainPolyline = addCasedRoutePolyline(
      layer,
      [
        [38.71, -9.14],
        [38.72, -9.13],
      ],
      {
        color: '#3b82f6',
      }
    );

    const layers = layer.getLayers() as leaflet.Polyline[];
    expect(layers).toHaveLength(2);

    const [casing, main] = layers;
    expect(main).toBe(mainPolyline);
    expect(casing.options.color).toBe('#ffffff');
    expect(casing.options.weight).toBe(7);
    expect(casing.options.opacity).toBe(0.85);
    expect(casing.options.dashArray).toBeUndefined();
    expect(casing.options.interactive).toBe(false);
    expect(casing.options.className).toBe('route-polyline-casing');

    expect(main.options.color).toBe('#3b82f6');
    expect(main.options.weight).toBe(4);
    expect(main.options.opacity).toBe(0.95);
    expect(main.options.dashArray).toBeUndefined();
    expect(main.options.className).toBe('route-polyline-main');
  });

  it('adds a non-interactive casing polyline underneath the main route polyline', () => {
    const layer = leaflet.layerGroup();
    const mainPolyline = addCasedRoutePolyline(
      layer,
      [
        [38.71, -9.14],
        [38.72, -9.13],
      ],
      {
        color: '#a855f7',
        weight: 4,
        dashArray: '6 6',
        className: 'custom-route',
      }
    );

    const layers = layer.getLayers() as leaflet.Polyline[];
    expect(layers).toHaveLength(2);

    const [casing, main] = layers;
    expect(main).toBe(mainPolyline);
    expect(casing.options.interactive).toBe(false);
    expect(casing.options.weight).toBe(7);
    expect(casing.options.dashArray).toBe('6 6');
    expect(casing.options.className).toBe('route-polyline-casing');

    expect(main.options.color).toBe('#a855f7');
    expect(main.options.weight).toBe(4);
    expect(main.options.dashArray).toBe('6 6');
    expect(main.options.className).toBe('route-polyline-main custom-route');
  });
});

describe('mapRoute - bindMarkerActivation', () => {
  it('activates on click, Enter, and Space and ignores unrelated keys', () => {
    const marker = leaflet.marker([38.71, -9.14]);
    const onActivate = vi.fn();
    bindMarkerActivation(marker, onActivate);

    marker.fire('click');
    expect(onActivate).toHaveBeenCalledTimes(1);

    const enterPrevent = vi.fn();
    const enterStop = vi.fn();
    marker.fire('keydown', {
      originalEvent: { key: 'Enter', preventDefault: enterPrevent, stopPropagation: enterStop },
    });
    expect(enterPrevent).toHaveBeenCalledTimes(1);
    expect(enterStop).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledTimes(2);

    const spacePrevent = vi.fn();
    const spaceStop = vi.fn();
    marker.fire('keydown', {
      originalEvent: { key: ' ', preventDefault: spacePrevent, stopPropagation: spaceStop },
    });
    expect(spacePrevent).toHaveBeenCalledTimes(1);
    expect(spaceStop).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledTimes(3);

    marker.fire('keydown', {
      originalEvent: { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() },
    });
    marker.fire('keydown', {
      originalEvent: { key: 'Tab', preventDefault: vi.fn(), stopPropagation: vi.fn() },
    });
    expect(onActivate).toHaveBeenCalledTimes(3);
  });

  it('calls DomEvent.stopPropagation when stopPropagation option is enabled', () => {
    const marker = leaflet.marker([38.71, -9.14]);
    const onActivate = vi.fn();
    const domStopSpy = vi.spyOn(leaflet.DomEvent, 'stopPropagation').mockImplementation(() => {
      return leaflet.DomEvent;
    });

    bindMarkerActivation(marker, onActivate, { stopPropagation: true });

    const clickEvent = { originalEvent: { stopPropagation: vi.fn() } };
    marker.fire('click', clickEvent);
    expect(domStopSpy).toHaveBeenCalledTimes(1);
    expect(onActivate).toHaveBeenCalledTimes(1);

    const keyEvent = {
      originalEvent: { key: 'Enter', preventDefault: vi.fn(), stopPropagation: vi.fn() },
    };
    marker.fire('keydown', keyEvent);
    expect(domStopSpy).toHaveBeenCalledTimes(2);
    expect(onActivate).toHaveBeenCalledTimes(2);

    domStopSpy.mockRestore();
  });
});
