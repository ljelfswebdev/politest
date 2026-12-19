import { periods } from "./control.js";

const locations = [
  ["Andalucía", "Málaga", "Sevilla", "Granada", "Córdoba"],
  ["Comunidad de Madrid", "Madrid", "Alcalá de Henares", "Getafe"],
  ["Cataluña", "Barcelona", "Girona", "Tarragona", "Lleida"],
  ["Galicia", "Vigo", "A Coruña", "Santiago de Compostela"],
  ["Comunitat Valenciana", "Valencia", "Alicante", "Castellón de la Plana"],
  ["Canarias", "Las Palmas de Gran Canaria", "Santa Cruz de Tenerife", "Arrecife"],
  ["País Vasco", "Bilbao", "Donostia", "Vitoria-Gasteiz"],
  ["Castilla y León", "Valladolid", "Salamanca", "Burgos", "León"],
  ["Región de Murcia", "Murcia", "Cartagena", "Lorca"],
  ["Illes Balears", "Palma", "Eivissa", "Maó"],
  ["Aragón", "Zaragoza", "Huesca", "Teruel"],
  ["Asturias", "Oviedo", "Gijón", "Avilés"],
  ["Castilla-La Mancha", "Toledo", "Albacete", "Cuenca", "Ciudad Real"],
  ["Navarra", "Pamplona", "Tudela", "Estella"],
  ["Cantabria", "Santander", "Torrelavega", "Castro-Urdiales"],
  ["Extremadura", "Cáceres", "Badajoz", "Mérida"],
  ["La Rioja", "Logroño", "Calahorra", "Haro"],
  ["Ceuta", "Ceuta"],
  ["Melilla", "Melilla"],
];

const topics = [
  ["Gramática en contexto", "Grammar in context"],
  ["Inglés visual", "Picture challenge"],
  ["Reto de cinco segundos", "Five-second quiz"],
  ["Detecta el error", "Spot the mistake"],
  ["Vocabulario de examen", "Exam vocabulary"],
  ["Reto contrarreloj", "Timed challenge"],
  ["Estrategia de examen", "Exam technique"],
];

export function slot(settings, now) {
  const { day, weekday } = periods(now);
  const index = weekday - 1;
  const n = Math.floor(Date.parse(day) / 86400000);
  const [region, ...cities] = locations[n % locations.length];
  const city = cities[Math.floor(n / locations.length) % cities.length];
  const [es, en] = topics[index];
  const design = [3, 6].includes(weekday) ? "reel" : "quiz";
  const level = ["básico", "intermedio", "avanzado"][n % 3];
  return { day, weekday, design, level, region, city, es, en, topic: settings.focus || es };
}

export function calendar(settings, now) {
  const noon = Date.parse(periods(now).day + "T12:00:00Z");
  return Array.from({ length: 7 }, (_, i) => slot(settings, noon + i * 86400000));
}
