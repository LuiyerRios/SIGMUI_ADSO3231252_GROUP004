// HU-000 · Parqueaderos FICTICIOS de Pereira y Dosquebradas para el mapa del inicio (OpenStreetMap).
// Cada uno representa una zona real del sistema (A–F): los espacios libres y el tipo de vehículo
// salen de la BD; aquí solo están el nombre y la ubicación en el mapa.
export const PARKING_LOTS = {
  A: { name: 'Plaza de Bolívar', city: 'Pereira', address: 'Cra. 7 con Calle 19, Centro', lat: 4.81387, lng: -75.6944 },
  B: { name: 'Lago Uribe Uribe', city: 'Pereira', address: 'Calle 25 con Cra. 8, Centro', lat: 4.8098, lng: -75.6905 },
  C: { name: 'Circunvalar', city: 'Pereira', address: 'Av. Circunvalar con Calle 10', lat: 4.8086, lng: -75.6856 },
  D: { name: 'Av. 30 de Agosto', city: 'Pereira', address: 'Av. 30 de Agosto con Calle 41', lat: 4.8165, lng: -75.7135 },
  E: { name: 'Parque Olaya Herrera', city: 'Pereira', address: 'Calle 13 con Cra. 13', lat: 4.8053, lng: -75.7006 },
  F: { name: 'Dosquebradas Centro', city: 'Dosquebradas', address: 'Av. Simón Bolívar con Calle 36', lat: 4.8392, lng: -75.672 }
};

// Tipo de vehículo con el que se muestra el "desde $X / h" según la clase de la zona
export const RATE_TYPE_BY_CLASS = { general: 'Car', motorcycle: 'Motorcycle', bicycle: 'Bicycle' };

// Tiempos que se pueden elegir en el mapa (24 = 1 día); son los mismos de "Start parking"
export const MAP_DURATIONS = [1, 2, 3, 4, 12, 24];

// Une los datos ficticios con la ocupación real de cada zona
export function buildPublicLots(zones = [], rates = {}) {
  return zones
    .filter((z) => PARKING_LOTS[z.code])
    .map((z) => {
      const lot = PARKING_LOTS[z.code];
      const rate = rates[RATE_TYPE_BY_CLASS[z.vehicleClass] || 'Car'] || {};
      return {
        zone: z.code,
        name: lot.name,
        city: lot.city,
        address: lot.address,
        lat: lot.lat,
        lng: lot.lng,
        vehicleClass: z.vehicleClass,
        classLabel: z.classLabel,
        free: z.free,
        total: z.total,
        isOpen: z.isOpen,
        scheduleText: z.scheduleText,
        ratePerHour: Number(rate.ratePerHour) || 0,
        ratePerDay: Number(rate.ratePerDay) || 0
      };
    });
}
