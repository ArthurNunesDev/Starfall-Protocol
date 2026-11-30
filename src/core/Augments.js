import { MAX_HEALTH } from "./Player.js";
import { POTION_DURATION, potionById } from "./potions.js";
import { bolt, brackets, glow, ring, sparks, additive, rgba, seedFrom, TAU, easeOut } from "./fx.js";
import { MAX_WEAPON_LEVEL, nextEvolution } from "./WeaponEvolution.js";
import { NEW_WEAPONS, WEAPONS, defaultWeaponFor, weaponById, weaponSummary } from "../data/weapons.js";

// Escolha de arma depois de um chefe: 1 carta de evolução + 4 armas novas.
const WEAPON_PREFIX = "arma:";
const WEAPON_CARDS = 4;
import { Pet, PET_KINDS, renderPetEffect } from "./Pets.js";
import { Gadgets, GADGET_RULES } from "./Gadgets.js";

// Aprimoramentos: a cada nível o operador escolhe 1 entre 3 cartas.
// Inspirado nos aumentos do modo Arena e em jogos de sobrevivência por ondas:
//   • raridades Prata, Ouro, Prismático e Estelar (a mais forte, rara), mais a
//     Evolução da Arma (até 10 níveis);
//   • sinergias: cartas do mesmo elemento (Fogo, Gelo, Elétrico…) ativam bônus
//     extras quando você junta 2, 3 ou 4 delas;
//   • combos: cartas que só aparecem quando você já tem outra (Tesla → Tempestade);
//   • pets: companheiros que lutam com você e sobem de nível;
//   • gatilhos "SE → ENTÃO" e a praga (infecção que pula de inimigo em inimigo),
//     inspirados na lógica de órgãos do Bioprototype.

export const RARITIES = Object.freeze({
  silver: { label: "PRATA", rgb: "201,211,222" },
  gold: { label: "OURO", rgb: "242,194,90" },
  prismatic: { label: "PRISMÁTICO", rgb: "205,160,255" },
  stellar: { label: "ESTELAR", rgb: "255,228,150" },
  evolution: { label: "EVOLUÇÃO DA ARMA", rgb: "105,229,245" },
  // Escolha de arma depois de um chefe.
  weapon: { label: "ARMA NOVA", rgb: "255,168,92" },
});

// Sinergias: contam quantos aprimoramentos diferentes de cada elemento você tem.
export const TRAITS = Object.freeze({
  fogo: { name: "FOGO", rgb: "255,140,60", tiers: [
    { count: 2, text: "+25% de dano de fogo e explosões" },
    { count: 4, text: "+35% de raio nas explosões e queimaduras 50% mais fortes" }] },
  gelo: { name: "GELO", rgb: "150,215,255", tiers: [
    { count: 2, text: "Lentidão 15% mais forte" },
    { count: 4, text: "Inimigos lentos recebem +25% de dano" }] },
  eletrico: { name: "ELÉTRICO", rgb: "120,235,255", tiers: [
    { count: 2, text: "Raios atingem +1 alvo" },
    { count: 4, text: "Raios causam +50% de dano e atordoam por 0,3 s" }] },
  sangue: { name: "SANGUE", rgb: "255,90,110", tiers: [
    { count: 2, text: "+5% de roubo de vida" },
    { count: 4, text: "Roubo de vida dobra com menos de 50% de vida" }] },
  precisao: { name: "PRECISÃO", rgb: "255,214,120", tiers: [
    { count: 2, text: "+10% de chance de crítico" },
    { count: 4, text: "Críticos causam +75% de dano" }] },
  matilha: { name: "MATILHA", rgb: "255,170,70", tiers: [
    { count: 2, text: "Pets causam +30% de dano" },
    { count: 3, text: "Pets atacam 30% mais rápido" },
    { count: 5, text: "Todos os pets ganham +1 nível" }] },
  bastiao: { name: "BASTIÃO", rgb: "170,195,215", tiers: [
    { count: 2, text: "Recebe 10% menos dano" },
    { count: 4, text: "+25 de escudo no começo de cada wave" }] },
  agilidade: { name: "AGILIDADE", rgb: "125,255,176", tiers: [
    { count: 2, text: "+8% de velocidade" },
    { count: 4, text: "+20% de cadência enquanto se move" }] },
  praga: { name: "PRAGA", rgb: "150,235,95", tiers: [
    { count: 2, text: "A infecção dura 50% mais" },
    { count: 3, text: "Infectados recebem +20% de dano" }] },
});

// Tempo para escolher um aprimoramento (depois disso, uma das cartas sai sozinha).
export const AUGMENT_PICK_TIME = 20;

const BASE_STATS = Object.freeze({
  weaponDamage: 1, fireRate: 1, range: 1, crit: 0, critMultiplier: 2, pierce: 0, execute: 0, giant: 0, echo: 0, echoCrit: false,
  farBonus: 0, weaponLevel: 0, allDamage: 1,
  speed: 1, maxHealth: 0, healthPct: 0, armor: 0, regen: 0, regenPct: 0, restRegen: 0, reserveHeal: 0, killGrowth: 0, magnet: 1, xp: 1, cooldownRate: 1, abilityDamage: 1,
  lifestealPct: 0, overheal: 0, killHeal: 0, orbHeal: 0, lowHpLifesteal: false,
  explosion: 0, tesla: 0, teslaInterval: 4, teslaJumps: 0, waveShield: 0, orbitals: 0, bladeHeal: 0, berserk: 0,
  meteor: 0, meteorCount: 1, meteorFire: false, groundFire: 0, blizzard: 0,
  burnOnHit: 0, chillOnHit: 0, conduct: 0, thorns: 0, shockwave: 0, adrenaline: 0, magnetPulse: 0, luck: 0,
  fireDamage: 1, fireRadius: 1, burnBoost: 1, chillBonus: 0, chilledVulnerability: 0,
  elecTargets: 0, elecDamage: 1, elecStun: 0, moveFireRate: 0,
  petPower: 1, petRate: 1, petBonusRank: 0,
  multishot: 0, aura: 0, frenzy: 0, supernova: 0, starfall: 0, singularity: 0, waveHeal: false, cataclysm: 0,
  critArc: 0, killShards: 0, firstMark: 0, rhythm: 0,
  virus: 0, virusJumps: 0, virusDuration: 4, virusBoost: 1, virusSpores: false, virusVulnerable: 0, raise: 0,
  // Dispositivos de combate (nível de cada um; veja Gadgets.js).
  gGrenade: 0, gPulse: 0, gOrbital: 0, gNova: 0, gLaser: 0, gArc: 0, gBlade: 0, gTurret: 0, gMines: 0, gDrone: 0,
});

const dec = (value) => value.toFixed(2).replace(/0$/, "").replace(".", ",");
const num = (value) => String(Math.round(value * 10) / 10).replace(".", ",");
const isPet = (augment) => Boolean(augment.pet);
const petCount = (loadout) => AUGMENTS.filter((augment) => isPet(augment) && loadout.rank(augment.id) > 0).length;
const hasPet = (loadout) => petCount(loadout) > 0;

// "text": efeito de um nível. "total(r)": efeito somado depois da escolha.
// "requires(loadout)": a carta só aparece se a condição for verdadeira (combos).
export const AUGMENTS = Object.freeze([
  // ---------- Prata ----------
  { id: "calibre", name: "Calibre Pesado", rarity: "silver", tag: "ARMA", traits: [], icon: "bullet", max: 5,
    text: "+15% de dano da arma.", total: (r) => `+${15 * r}% de dano`, stats: (s, r) => { s.weaponDamage += 0.15 * r; } },
  { id: "gatilho", name: "Gatilho Sensível", rarity: "silver", tag: "ARMA", traits: ["agilidade"], icon: "trigger", max: 5,
    text: "+12% de cadência da arma.", total: (r) => `+${12 * r}% de cadência`, stats: (s, r) => { s.fireRate += 0.12 * r; } },
  { id: "propulsores", name: "Botas Propulsoras", rarity: "silver", tag: "MOBILIDADE", traits: ["agilidade"], icon: "boot", max: 4,
    text: "+8% de velocidade de movimento.", total: (r) => `+${8 * r}% de velocidade`, stats: (s, r) => { s.speed += 0.08 * r; } },
  { id: "placas", name: "Placas Reforçadas", rarity: "silver", tag: "DEFESA", traits: ["bastiao"], icon: "heart", max: 5,
    text: "+10 de vida máxima e cura 10 na hora.", total: (r) => `+${10 * r} de vida máxima`, stats: (s, r) => { s.maxHealth += 10 * r; },
    onPick: (player) => player.heal(10) },
  { id: "kitmedico", name: "Kit Médico", rarity: "silver", tag: "DEFESA", traits: [], icon: "medkit", max: 3,
    text: "Cura 35% da vida na hora e dá +5 de vida máxima.", total: (r) => `+${5 * r} de vida máxima`, stats: (s, r) => { s.maxHealth += 5 * r; },
    onPick: (player) => player.heal(player.maxHealth * 0.35) },
  { id: "ima", name: "Ímã de Dados", rarity: "silver", tag: "UTILIDADE", traits: [], icon: "magnet", max: 3,
    text: "+50% de alcance para puxar as bolinhas de XP.", total: (r) => `+${50 * r}% de alcance do ímã`, stats: (s, r) => { s.magnet += 0.5 * r; } },
  { id: "resfriador", name: "Resfriador Criogênico", rarity: "silver", tag: "HABILIDADE", traits: ["gelo"], icon: "frost", max: 4,
    text: "Habilidades recarregam 10% mais rápido.", total: (r) => `Recarga ${10 * r}% mais rápida`, stats: (s, r) => { s.cooldownRate += 0.1 * r; } },
  { id: "telemetria", name: "Mira Telemétrica", rarity: "silver", tag: "ARMA", traits: ["precisao"], icon: "scope", max: 3,
    text: "+15% de alcance da arma.", total: (r) => `+${15 * r}% de alcance`, stats: (s, r) => { s.range += 0.15 * r; } },
  { id: "nanorreparo", name: "Nanorreparo", rarity: "silver", tag: "DEFESA", traits: ["bastiao"], icon: "repair", max: 3,
    text: "Regenera 0,5% da vida máxima por segundo.", total: (r) => `${dec(0.5 * r)}% da vida por segundo`, stats: (s, r) => { s.regenPct += 0.005 * r; } },
  { id: "analise", name: "Análise de Campo", rarity: "silver", tag: "UTILIDADE", traits: [], icon: "star", max: 3,
    text: "+15% de experiência recolhida.", total: (r) => `+${15 * r}% de XP`, stats: (s, r) => { s.xp += 0.15 * r; } },
  { id: "amplificador", name: "Amplificador", rarity: "silver", tag: "HABILIDADE", traits: [], icon: "bolt", max: 5,
    text: "+12% de dano das habilidades, pets e aprimoramentos.", total: (r) => `+${12 * r}% de dano de habilidade`, stats: (s, r) => { s.abilityDamage += 0.12 * r; } },
  { id: "olho", name: "Olho de Águia", rarity: "silver", tag: "ARMA", traits: ["precisao"], icon: "eagle", max: 3,
    text: "+20% de dano da arma contra inimigos a mais de 250 de distância.", total: (r) => `+${20 * r}% de longe`, stats: (s, r) => { s.farBonus += 0.2 * r; } },
  { id: "adrenalina", name: "Adrenalina", rarity: "silver", tag: "MOBILIDADE", traits: ["agilidade"], icon: "rush", max: 3,
    text: "Depois de cada abate: +20% de velocidade e de cadência por 2 s.", total: (r) => `Dura ${2 + (r - 1)} s`, stats: (s, r) => { s.adrenaline += r; } },
  { id: "coletor", name: "Coletor Vital", rarity: "silver", tag: "DEFESA", traits: ["sangue"], icon: "vial", max: 3,
    text: "Cada bolinha de XP recolhida cura 0,25 de vida.", total: (r) => `${dec(0.25 * r)} de vida por bolinha`, stats: (s, r) => { s.orbHeal += 0.25 * r; } },
  { id: "treinador", name: "Treinador de Campo", rarity: "silver", tag: "PET", traits: ["matilha"], icon: "whistle", max: 3,
    requires: hasPet, requiresText: "um pet",
    text: "Seus pets causam +25% de dano e atacam 15% mais rápido.", total: (r) => `Pets +${25 * r}% de dano`, stats: (s, r) => { s.petPower += 0.25 * r; s.petRate += 0.15 * r; } },
  { id: "trevo", name: "Trevo Quântico", rarity: "silver", tag: "SORTE", traits: [], icon: "clover", max: 3,
    text: "+1 rerrolagem agora e cartas raras aparecem mais.", total: (r) => `+${5 * r}% de sorte`, stats: (s, r) => { s.luck += 0.05 * r; },
    onPick: (player, rank, loadout) => loadout.grantReroll() },
  { id: "motorista", name: "Motorista de Tanque", rarity: "silver", tag: "VEÍCULO", traits: [], icon: "tank", max: 1,
    text: "Libera o M3A3 Bradley estacionado no mapa: chegue perto e aperte F para dirigir (F de novo para sair).",
    total: () => "Pode dirigir o Bradley (F)", stats: () => {} },
  // Dispositivos de combate (agem sozinhos ao lado da arma).
  { id: "campo-pulso", name: "Campo de Pulso", rarity: "silver", tag: "DISPOSITIVO", traits: ["eletrico"], icon: "pulsefield", max: 3,
    text: "A cada 1,5 s, um pulso elétrico em volta de você fere e afasta os inimigos colados (raio 120).",
    total: (r) => `${num(GADGET_RULES.pulse.damage(r))} de dano por pulso, raio ${GADGET_RULES.pulse.radius(r)}`, stats: (s, r) => { s.gPulse = r; } },
  { id: "mina-proximidade", name: "Mina de Proximidade", rarity: "silver", tag: "DISPOSITIVO", traits: ["fogo"], icon: "mine", max: 3,
    text: "Andando, você solta minas que explodem quando um inimigo chega perto (até 4). No nível 3, soltam estilhaços.",
    total: (r) => `Até ${GADGET_RULES.mines.max(r)} minas${r >= 3 ? " com estilhaços" : ""}`, stats: (s, r) => { s.gMines = r; } },
  { id: "imatotal", name: "Ímã Total", rarity: "silver", tag: "COMBO", traits: [], icon: "vortex", max: 1, combo: true,
    requires: (l) => l.rank("ima") > 0, requiresText: "Ímã de Dados",
    text: "A cada 12 s, todas as bolinhas de XP do mapa vêm até você.", total: () => "Puxa tudo a cada 12 s", stats: (s) => { s.magnetPulse = 12; } },

  // ---------- Ouro ----------
  { id: "reparador", name: "Reparador de Máquinas", rarity: "gold", tag: "VEÍCULO", traits: [], icon: "wrench", max: 1,
    text: "O único jeito de consertar o Bradley: a pé, encostado nele, conserta 4% da blindagem por segundo; dirigindo, libera o Reparo de Campo (C).",
    total: () => "Conserta o Bradley", stats: () => {} },
  { id: "pontofraco", name: "Ponto Fraco", rarity: "gold", tag: "ARMA", traits: ["precisao"], icon: "crit", max: 3,
    text: "+15% de chance de crítico. Crítico causa o dobro de dano.", total: (r) => `${15 * r}% de chance de crítico`, stats: (s, r) => { s.crit += 0.15 * r; } },
  { id: "sifao", name: "Sifão Vital", rarity: "gold", tag: "DEFESA", traits: ["sangue"], icon: "drop", max: 3,
    text: "Cada inimigo que você abate cura 1 de vida.", total: (r) => `${r} de vida por abate`, stats: (s, r) => { s.killHeal += r; } },
  { id: "vampirismo", name: "Vampirismo", rarity: "gold", tag: "DEFESA", traits: ["sangue"], icon: "fang", max: 3,
    text: "Roubo de vida: cura 6% de todo dano que você causa.", total: (r) => `${6 * r}% de roubo de vida`, stats: (s, r) => { s.lifestealPct += 0.06 * r; } },
  { id: "eco", name: "Disparo Eco", rarity: "gold", tag: "ARMA", traits: ["agilidade"], icon: "echo", max: 2,
    text: "25% de chance de a arma disparar de novo na hora.", total: (r) => `${25 * r}% de chance de eco`, stats: (s, r) => { s.echo += 0.25 * r; } },
  { id: "blindagem", name: "Blindagem Titânica", rarity: "gold", tag: "DEFESA", traits: ["bastiao"], icon: "shield", max: 3,
    text: "Recebe 12% menos dano.", total: (r) => `−${12 * r}% de dano recebido`, stats: (s, r) => { s.armor += 0.12 * r; } },
  { id: "executor", name: "Executor", rarity: "gold", tag: "ARMA", traits: ["precisao"], icon: "skull", max: 2,
    text: "+40% de dano contra inimigos com menos de 35% de vida.", total: (r) => `+${40 * r}% contra feridos`, stats: (s, r) => { s.execute += 0.4 * r; } },
  { id: "cacador", name: "Caçador de Gigantes", rarity: "gold", tag: "ARMA", traits: ["precisao"], icon: "giant", max: 2,
    text: "+30% de dano contra chefes, Crawlers e Bloaters.", total: (r) => `+${30 * r}% contra grandes`, stats: (s, r) => { s.giant += 0.3 * r; } },
  { id: "combustao", name: "Combustão", rarity: "gold", tag: "ÁREA", traits: ["fogo"], icon: "burst", max: 2,
    text: "Inimigos que você abate explodem e ferem quem está perto.", total: (r) => `Explosão nível ${r}`, stats: (s, r) => { s.explosion += r; } },
  { id: "tesla", name: "Bobina de Tesla", rarity: "gold", tag: "ÁREA", traits: ["eletrico"], icon: "coil", max: 3,
    text: "A cada 4 s, um raio atinge os inimigos mais próximos.", total: (r) => `Raio em ${2 + r} alvos`, stats: (s, r) => { s.tesla += r; } },
  { id: "gerador", name: "Gerador de Escudo", rarity: "gold", tag: "DEFESA", traits: ["bastiao"], icon: "battery", max: 3,
    text: "Ganha 20 de escudo no começo de cada wave.", total: (r) => `+${20 * r} de escudo por wave`, stats: (s, r) => { s.waveShield += 20 * r; },
    onPick: (player) => player.addShield(20) },
  { id: "perfurante", name: "Munição Perfurante", rarity: "gold", tag: "ARMA", traits: [], icon: "pierce", max: 2,
    text: "Tiros atravessam +1 inimigo; o arco salta +1 vez; o cone fica mais largo.", total: (r) => `+${r} de perfuração`, stats: (s, r) => { s.pierce += r; } },
  { id: "brasas", name: "Munição Incendiária", rarity: "gold", tag: "ARMA", traits: ["fogo"], icon: "ember", max: 2,
    text: "Acertos da arma queimam o alvo: 1 de dano por segundo por 3 s.", total: (r) => `Queima ${r} por segundo`, stats: (s, r) => { s.burnOnHit += r; } },
  { id: "congelante", name: "Munição Criogênica", rarity: "gold", tag: "ARMA", traits: ["gelo"], icon: "snow", max: 2,
    text: "Acertos da arma deixam o alvo 25% mais lento por 2 s.", total: (r) => `${15 + 10 * r}% de lentidão`, stats: (s, r) => { s.chillOnHit += 0.15 + 0.1 * r; } },
  { id: "condutor", name: "Arco Condutor", rarity: "gold", tag: "ARMA", traits: ["eletrico"], icon: "chain", max: 3,
    text: "Cada acerto da arma tem 15% de chance de soltar um raio em 2 inimigos próximos.", total: (r) => `${5 + 10 * r}% de chance`, stats: (s, r) => { s.conduct += 0.05 + 0.1 * r; } },
  { id: "espinhos", name: "Carapaça de Espinhos", rarity: "gold", tag: "DEFESA", traits: ["bastiao"], icon: "thorns", max: 2,
    text: "Quando você sofre dano, os inimigos em volta levam 5 de dano.", total: (r) => `${5 * r} de dano de espinhos`, stats: (s, r) => { s.thorns += 5 * r; } },
  { id: "tempestade", name: "Tempestade Elétrica", rarity: "gold", tag: "COMBO", traits: ["eletrico"], icon: "storm", max: 1, combo: true,
    requires: (l) => l.rank("tesla") > 0, requiresText: "Bobina de Tesla",
    text: "A Bobina de Tesla dispara a cada 2 s e cada raio salta para mais 2 inimigos.", total: () => "Tesla turbinada", stats: (s) => { s.teslaInterval = 2; s.teslaJumps += 2; } },
  { id: "inferno", name: "Chão em Chamas", rarity: "gold", tag: "COMBO", traits: ["fogo"], icon: "fireground", max: 1, combo: true,
    requires: (l) => l.rank("combustao") > 0, requiresText: "Combustão",
    text: "Explosões deixam chamas no chão por 3 s que queimam quem passar.", total: () => "Chamas no chão", stats: (s) => { s.groundFire = 2; } },
  { id: "ecocritico", name: "Eco Crítico", rarity: "gold", tag: "COMBO", traits: ["precisao"], icon: "echo", max: 1, combo: true,
    requires: (l) => l.rank("eco") > 0 && l.rank("pontofraco") > 0, requiresText: "Disparo Eco + Ponto Fraco",
    text: "Todo disparo eco é crítico, e críticos causam +50% de dano.", total: () => "Ecos sempre críticos", stats: (s) => { s.echoCrit = true; s.critMultiplier += 0.5; } },
  { id: "carapaca", name: "Carapaça Reativa", rarity: "gold", tag: "COMBO", traits: ["bastiao"], icon: "reactive", max: 1, combo: true,
    requires: (l) => l.rank("gerador") > 0, requiresText: "Gerador de Escudo",
    text: "Quando o escudo quebra, solta uma onda que causa 8 de dano e empurra (a cada 4 s).", total: () => "Onda reativa", stats: (s) => { s.shockwave = 8; } },
  { id: "granada-gravidade", name: "Granada de Gravidade", rarity: "gold", tag: "DISPOSITIVO", traits: [], icon: "grenade", max: 3,
    text: "A cada 6 s, lança uma granada no maior grupo por perto: abre um poço que puxa os inimigos para o centro e fere quem fica dentro. No nível 3, implode no fim.",
    total: (r) => `Poço de raio ${GADGET_RULES.grenade.radius(r)}${r >= 3 ? " que implode" : ""}`, stats: (s, r) => { s.gGrenade = r; } },
  { id: "chuva-orbital", name: "Chuva Orbital", rarity: "gold", tag: "DISPOSITIVO", traits: ["fogo"], icon: "orbital", max: 3,
    text: "A cada 5 s, marca 3 áreas em cima dos inimigos e um bombardeio cai em cada uma logo depois.",
    total: (r) => `${GADGET_RULES.orbital.marks(r)} bombardeios a cada 5 s`, stats: (s, r) => { s.gOrbital = r; } },
  { id: "onda-choque", name: "Onda de Choque", rarity: "gold", tag: "DISPOSITIVO", traits: ["bastiao"], icon: "wave", max: 3,
    text: "A cada 5 s, uma onda em volta de você fere e empurra os inimigos para longe (raio 150). No nível 3, atordoa.",
    total: (r) => `Onda a cada ${num(GADGET_RULES.nova.interval(r))} s${r >= 3 ? " que atordoa" : ""}`, stats: (s, r) => { s.gNova = r; } },
  { id: "laser-continuo", name: "Laser Contínuo", rarity: "gold", tag: "DISPOSITIVO", traits: ["eletrico"], icon: "laser", max: 3,
    text: "Um feixe de laser fica ligado no inimigo mais próximo (3 de dano por segundo). No nível 3, atravessa todos na linha.",
    total: (r) => `${num(GADGET_RULES.laser.dps(r))} de dano por segundo${r >= 3 ? ", atravessa" : ""}`, stats: (s, r) => { s.gLaser = r; } },
  { id: "arco-eletrico", name: "Arco Elétrico", rarity: "gold", tag: "DISPOSITIVO", traits: ["eletrico"], icon: "arclash", max: 3,
    text: "A cada 2,5 s, um raio sai do inimigo mais próximo e salta por 4 inimigos. No nível 3, atordoa.",
    total: (r) => `Salta por ${GADGET_RULES.arc.jumps(r)} inimigos`, stats: (s, r) => { s.gArc = r; } },
  { id: "lamina-plasma", name: "Lâmina de Plasma", rarity: "gold", tag: "DISPOSITIVO", traits: ["agilidade"], icon: "blade", max: 3,
    text: "A cada 2,2 s, uma lâmina de plasma corta em arco os inimigos perto de você. No nível 3, corta na frente e atrás.",
    total: (r) => `${GADGET_RULES.blade.damage(r)} de dano por corte${r >= 3 ? ", frente e trás" : ""}`, stats: (s, r) => { s.gBlade = r; } },
  { id: "torreta-portatil", name: "Torreta Portátil", rarity: "gold", tag: "DISPOSITIVO", traits: [], icon: "turret", max: 3,
    text: "A cada 10 s, monta uma torreta perto dos inimigos que atira sozinha por 8 s. No nível 2, até 2 torretas; no 3, cada uma atira em 2 alvos.",
    total: (r) => `${GADGET_RULES.turret.max(r)} torreta${r > 1 ? "s" : ""}${r >= 3 ? " com tiro duplo" : ""}`, stats: (s, r) => { s.gTurret = r; } },
  { id: "drone-reparo", name: "Drone de Reparo", rarity: "gold", tag: "DISPOSITIVO", traits: ["bastiao"], icon: "repairdrone", max: 3,
    text: "Um drone voa com você e, a cada 4 s, cura 3% da vida de quem estiver mais ferido por perto (você ou um aliado). No nível 3, também dá escudo.",
    total: (r) => `Cura ${Math.round(GADGET_RULES.drone.heal(r) * 100)}% a cada 4 s${r >= 3 ? " + escudo" : ""}`, stats: (s, r) => { s.gDrone = r; } },
  { id: "pet-drone", name: "Drone Sentinela", rarity: "gold", tag: "PET", traits: ["matilha"], icon: "drone", max: 3, pet: "drone",
    text: "Um drone voa com você e atira laser no inimigo mais próximo. No nível 3, atira em 2.", total: (r) => `Drone nível ${r}`, stats: () => {} },
  { id: "pet-cao", name: "Faro, o Cão Robô", rarity: "gold", tag: "PET", traits: ["matilha"], icon: "hound", max: 3, pet: "hound",
    text: "Um cão robô corre até os inimigos e morde. No nível 3, a mordida atordoa.", total: (r) => `Faro nível ${r}`, stats: () => {} },
  { id: "pet-medico", name: "Drone Médico", rarity: "gold", tag: "PET", traits: ["matilha"], icon: "medic", max: 3, pet: "medic",
    text: "Cura 1 de vida a cada 7 s. A partir do nível 2, também dá escudo.", total: (r) => `Médico nível ${r}`, stats: () => {} },
  { id: "pet-gelo", name: "Espírito Gélido", rarity: "gold", tag: "PET", traits: ["matilha", "gelo"], icon: "frostpet", max: 3, pet: "frost",
    text: "Deixa lentos os inimigos perto de você e atira estilhaços de gelo.", total: (r) => `Espírito nível ${r}`, stats: () => {} },
  { id: "pet-enxame", name: "Enxame de Nanobots", rarity: "gold", tag: "PET", traits: ["matilha", "praga"], icon: "swarm", max: 3, pet: "swarm",
    text: "Uma nuvem de nanorrobôs gruda no inimigo mais próximo e o desmonta.", total: (r) => `Enxame nível ${r}`, stats: () => {} },
  { id: "titanico", name: "Sangue Titânico", rarity: "gold", tag: "DEFESA", traits: ["bastiao"], icon: "titan", max: 2,
    text: "+30 de vida máxima, mas −6% de velocidade.", total: (r) => `+${30 * r} de vida máxima`, stats: (s, r) => { s.maxHealth += 30 * r; s.speed -= 0.06 * r; },
    onPick: (player) => player.heal(30) },
  { id: "reserva", name: "Coração Reserva", rarity: "gold", tag: "DEFESA", traits: ["bastiao"], icon: "reserve", max: 1,
    text: "Ao cair abaixo de 30% da vida, cura 40% da vida máxima na hora (a cada 40 s).", total: () => "Cura de emergência", stats: (s) => { s.reserveHeal = 0.4; } },
  { id: "medula", name: "Medula Regenerativa", rarity: "gold", tag: "DEFESA", traits: ["sangue"], icon: "marrow", max: 2,
    text: "Depois de 3 s sem levar dano, regenera 3% da vida máxima por segundo.", total: (r) => `${1 + 2 * r}% por segundo em repouso`, stats: (s, r) => { s.restRegen += 0.01 + 0.02 * r; } },
  { id: "multitiro", name: "Disparo Múltiplo", rarity: "gold", tag: "ARMA", traits: ["agilidade"], icon: "multishot", max: 2,
    text: "A arma também dispara em +1 inimigo próximo, com 75% do dano.", total: (r) => `+${r} alvo${r > 1 ? "s" : ""} por disparo`, stats: (s, r) => { s.multishot += r; } },
  { id: "aura", name: "Campo Radiante", rarity: "gold", tag: "ÁREA", traits: ["fogo"], icon: "aura", max: 3,
    text: "Uma aura de calor queima os inimigos colados em você: 3 de dano por segundo num raio de 110.", total: (r) => `${3 * r} de dano por segundo`, stats: (s, r) => { s.aura += r; } },
  { id: "frenesi", name: "Frenesi", rarity: "gold", tag: "ARMA", traits: ["agilidade"], icon: "frenzy", max: 2,
    text: "Cada abate dá +5% de cadência por 4 s, acumulando até +50%.", total: (r) => `Até +${50 * r}% de cadência`, stats: (s, r) => { s.frenzy += r; } },
  // Gatilhos: uma condição liga um efeito, como os órgãos encadeados do Bioprototype.
  { id: "gatilho-arco", name: "Gatilho de Arco", rarity: "gold", tag: "GATILHO", traits: ["precisao", "eletrico"], icon: "critarc", max: 2,
    text: "SE a arma acertar um crítico, ENTÃO um arco salta para 3 inimigos próximos com 60% do dano.", total: (r) => `Arco em ${1 + 2 * r} inimigos`, stats: (s, r) => { s.critArc += r; } },
  { id: "gatilho-estilhaco", name: "Gatilho de Estilhaços", rarity: "gold", tag: "GATILHO", traits: [], icon: "shards", max: 2,
    text: "SE você abater um inimigo, ENTÃO ele solta 4 estilhaços em cruz que atravessam 2 inimigos.", total: (r) => `${2 + 2 * r} estilhaços por abate`, stats: (s, r) => { s.killShards += r; } },
  { id: "gatilho-marca", name: "Gatilho de Marca", rarity: "gold", tag: "GATILHO", traits: ["precisao"], icon: "mark", max: 1,
    text: "SE for o primeiro acerto num inimigo, ENTÃO ele fica marcado e recebe +35% de dano por 4 s.", total: () => "Primeiro acerto marca", stats: (s) => { s.firstMark = 0.35; } },
  { id: "gatilho-ritmo", name: "Gatilho de Ritmo", rarity: "gold", tag: "GATILHO", traits: ["agilidade"], icon: "rhythm", max: 2,
    text: "A cada 8 disparos da arma, ENTÃO 8 estilhaços saem em volta de você.", total: (r) => `${6 + 2 * r} estilhaços a cada ${10 - 2 * r} disparos`, stats: (s, r) => { s.rhythm += r; } },
  { id: "nanovirus", name: "Nanovírus", rarity: "gold", tag: "ARMA", traits: ["praga"], icon: "virus", max: 2,
    text: "Acertos da arma infectam: 2 de dano por segundo por 4 s. Quando um infectado cai, a infecção pula para 2 inimigos próximos.", total: (r) => `Infecção de ${2 * r} por segundo`,
    stats: (s, r) => { s.virus += 2 * r; s.virusJumps = Math.max(s.virusJumps, 2); } },

  // ---------- Prismático ----------
  { id: "anjo", name: "Anjo da Guarda", rarity: "prismatic", tag: "DEFESA", traits: ["bastiao"], icon: "angel", max: 1,
    text: "Uma vez por partida, ao cair, você volta com metade da vida e fica 2 s invulnerável.", total: () => "1 retorno", stats: () => {},
    onPick: (player) => { player.extraLives += 1; } },
  { id: "laminas", name: "Lâminas Orbitais", rarity: "prismatic", tag: "ÁREA", traits: [], icon: "orbit", max: 2,
    text: "Três lâminas de energia giram ao seu redor cortando quem encostar.", total: (r) => `${3 * r} lâminas`, stats: (s, r) => { s.orbitals += 3 * r; } },
  { id: "sobrecarga", name: "Sobrecarga Infinita", rarity: "prismatic", tag: "ARMA", traits: ["eletrico", "agilidade"], icon: "infinity", max: 1,
    text: "+30% de cadência e habilidades recarregam 25% mais rápido.", total: () => "Sobrecarga ativa", stats: (s) => { s.fireRate += 0.3; s.cooldownRate += 0.25; } },
  { id: "berserker", name: "Fúria Berserker", rarity: "prismatic", tag: "ARMA", traits: ["sangue"], icon: "flame", max: 1,
    text: "Quanto menos vida, mais dano: até +80% de dano da arma.", total: () => "Até +80% de dano", stats: (s) => { s.berserk += 0.8; } },
  { id: "colosso", name: "Núcleo Colossal", rarity: "prismatic", tag: "DEFESA", traits: ["bastiao"], icon: "fortress", max: 1,
    text: "+40 de vida máxima e regenera 1% da vida máxima por segundo.", total: () => "+40 de vida e regeneração", stats: (s) => { s.maxHealth += 40; s.regenPct += 0.01; },
    onPick: (player) => player.heal(40) },
  { id: "hipertrofia", name: "Hipertrofia Estelar", rarity: "prismatic", tag: "DEFESA", traits: ["bastiao"], icon: "growth", max: 1,
    text: "+25% de vida máxima, e cada abate dá +0,5 de vida máxima para sempre (até +80).", total: () => "Cresce a cada abate", stats: (s) => { s.healthPct += 0.25; s.killGrowth = 0.5; } },
  { id: "meteoro", name: "Chuva de Meteoros", rarity: "prismatic", tag: "ÁREA", traits: ["fogo"], icon: "meteor", max: 1,
    text: "A cada 6 s, um meteoro cai sobre o inimigo mais forte por perto.", total: () => "Meteoro a cada 6 s", stats: (s) => { s.meteor += 1; } },
  { id: "pacto", name: "Pacto de Sangue", rarity: "prismatic", tag: "DEFESA", traits: ["sangue"], icon: "pact", max: 1,
    text: "+20% de todo dano e +8% de roubo de vida. A cura que passar do máximo vira escudo (até 30).", total: () => "Pacto selado",
    stats: (s) => { s.allDamage += 0.2; s.lifestealPct += 0.08; s.overheal = 30; } },
  { id: "nevasca", name: "Nevasca", rarity: "prismatic", tag: "ÁREA", traits: ["gelo"], icon: "blizzard", max: 1,
    text: "A cada 8 s, uma onda de gelo congela por 1 s e fere todos os inimigos em volta.", total: () => "Nevasca a cada 8 s", stats: (s) => { s.blizzard = 1; } },
  { id: "pet-dragao", name: "Dragãozinho de Plasma", rarity: "prismatic", tag: "PET", traits: ["matilha", "fogo"], icon: "dragon", max: 3, pet: "dragon",
    text: "Um dragão voa até os inimigos e cospe fogo em cone, deixando-os queimando.", total: (r) => `Dragão nível ${r}`, stats: () => {} },
  { id: "pet-golias", name: "Golias, o Mini-Mech", rarity: "prismatic", tag: "PET", traits: ["matilha", "bastiao"], icon: "golem", max: 3, pet: "golem",
    text: "Um robô pesado provoca os inimigos para atacarem ele e esmaga quem chega perto.", total: (r) => `Golias nível ${r}`, stats: () => {} },
  { id: "alfa", name: "Alfa da Matilha", rarity: "prismatic", tag: "COMBO", traits: ["matilha"], icon: "crown", max: 1, combo: true,
    requires: (l) => petCount(l) >= 2, requiresText: "2 pets",
    text: "Todos os pets ganham +1 nível (até 4) e +40% de dano.", total: () => "Matilha liderada", stats: (s) => { s.petBonusRank += 1; s.petPower += 0.4; } },
  { id: "laminasvamp", name: "Lâminas Sanguinárias", rarity: "prismatic", tag: "COMBO", traits: ["sangue"], icon: "bloodblade", max: 1, combo: true,
    requires: (l) => l.rank("laminas") > 0, requiresText: "Lâminas Orbitais",
    text: "+2 lâminas orbitais, e cada corte cura 0,1 de vida.", total: () => "Lâminas que curam", stats: (s) => { s.orbitals += 2; s.bladeHeal = 0.1; } },
  { id: "chuva", name: "Chuva Torrencial", rarity: "prismatic", tag: "COMBO", traits: ["fogo"], icon: "rain", max: 1, combo: true,
    requires: (l) => l.rank("meteoro") > 0, requiresText: "Chuva de Meteoros",
    text: "Caem 3 meteoros de uma vez, e o chão queima onde eles caem.", total: () => "3 meteoros", stats: (s) => { s.meteorCount = 3; s.meteorFire = true; s.groundFire = Math.max(s.groundFire, 2); } },

  { id: "supernova", name: "Supernova", rarity: "prismatic", tag: "ÁREA", traits: ["fogo"], icon: "supernova", max: 1,
    text: "A cada 25 abates, uma supernova explode ao seu redor: muito dano num raio de 260 e empurra todo mundo.", total: () => "Supernova a cada 25 abates", stats: (s) => { s.supernova = 25; } },
  { id: "chuvaestelar", name: "Chuva Estelar", rarity: "prismatic", tag: "ÁREA", traits: [], icon: "starfall", max: 1,
    text: "A cada 4 s caem 5 estrelas sobre inimigos perto de você, cada uma causando dano em área.", total: () => "5 estrelas a cada 4 s", stats: (s) => { s.starfall = 5; } },
  { id: "singularidade", name: "Singularidade", rarity: "prismatic", tag: "ÁREA", traits: ["eletrico"], icon: "singularity", max: 1,
    text: "A cada 9 s um buraco negro abre no maior grupo de inimigos por perto: puxa todos por 2,5 s, fere e implode.", total: () => "Buraco negro a cada 9 s", stats: (s) => { s.singularity = 1; } },
  { id: "coracao", name: "Coração Estelar", rarity: "prismatic", tag: "DEFESA", traits: ["bastiao"], icon: "core", max: 1,
    text: "+30 de vida máxima e, no começo de cada wave, recupera toda a vida.", total: () => "Vida cheia a cada wave", stats: (s) => { s.maxHealth += 30; s.waveHeal = true; },
    onPick: (player) => player.heal(player.maxHealth) },

  { id: "pandemia", name: "Pandemia", rarity: "prismatic", tag: "COMBO", traits: ["praga"], icon: "pandemic", max: 1, combo: true,
    requires: (l) => l.rank("nanovirus") > 0, requiresText: "Nanovírus",
    text: "A infecção causa o dobro de dano e pula para 4 inimigos. Infectados explodem em esporos ao cair.", total: () => "Pandemia", stats: (s) => { s.virusBoost = 2; s.virusJumps = 4; s.virusSpores = true; } },
  { id: "reanimar", name: "Exército Reanimado", rarity: "prismatic", tag: "PET", traits: ["praga", "matilha"], icon: "raise", max: 1,
    text: "Inimigos que você abate têm 12% de chance de voltar como aliados por 10 s e lutar por você (até 8 ao mesmo tempo).", total: () => "Abatidos voltam do seu lado", stats: (s) => { s.raise = 0.12; } },

  // ---------- Estelar (a raridade mais forte; rara, garantida a cada 10 níveis) ----------
  { id: "arsenal", name: "Arsenal Estelar", rarity: "stellar", tag: "ARMA", traits: ["precisao"], icon: "arsenal", max: 1,
    text: "+50% de dano e +40% de cadência da arma, e ela dispara em +1 inimigo extra.", total: () => "Arma estelar", stats: (s) => { s.weaponDamage += 0.5; s.fireRate += 0.4; s.multishot += 1; } },
  { id: "avatar", name: "Avatar Imortal", rarity: "stellar", tag: "DEFESA", traits: ["bastiao", "sangue"], icon: "avatar", max: 1,
    text: "+60 de vida máxima, recebe 25% menos dano e regenera 2% da vida máxima por segundo.", total: () => "Quase imortal", stats: (s) => { s.maxHealth += 60; s.armor += 0.25; s.regenPct += 0.02; },
    onPick: (player) => player.heal(60) },
  { id: "cataclismo", name: "Cataclismo", rarity: "stellar", tag: "ÁREA", traits: ["fogo"], icon: "cataclysm", max: 1,
    text: "A cada 10 s, 14 meteoros caem sobre os inimigos em toda a tela.", total: () => "14 meteoros a cada 10 s", stats: (s) => { s.cataclysm = 14; } },
  { id: "eclipse", name: "Eclipse", rarity: "stellar", tag: "HABILIDADE", traits: ["eletrico"], icon: "eclipse", max: 1,
    text: "Habilidades recarregam 60% mais rápido e causam +60% de dano (pets e aprimoramentos também).", total: () => "Poder do eclipse", stats: (s) => { s.cooldownRate += 0.6; s.abilityDamage += 0.6; } },

  // ---------- Evolução da arma (o texto muda conforme o operador) ----------
  { id: "evolucao", name: "Evolução da Arma", rarity: "evolution", tag: "ARMA", traits: [], icon: "upgrade", max: MAX_WEAPON_LEVEL,
    text: "", total: (r) => `Arma nível ${r}`, stats: (s, r) => { s.weaponLevel = r; } },
]);

const PET_AUGMENTS = Object.freeze(AUGMENTS.filter(isPet).map((augment) => augment.id));
const BY_ID = new Map(AUGMENTS.map((augment) => [augment.id, augment]));
export function findAugment(id) { return BY_ID.get(id) ?? null; }

const START_REROLLS = 3;
export const LEVEL_HEALTH = 10;
// Atributo Dano (estilo LoL): 10 no nível 1 e +15% da base por nível. A arma
// atira uma fração dele e as habilidades somam "base + X% do Dano".
export const BASE_ATTACK = 10;
export const ATTACK_PER_LEVEL = 0.15;
export function attackDamageAt(level) { return BASE_ATTACK * (1 + ATTACK_PER_LEVEL * (Math.max(1, Math.floor(level) || 1) - 1)); }
const GROWTH_CAP = 80;
const MAX_REROLLS = 5;
const ORBIT_RADIUS = 76;
const ORBIT_SPEED = 3.2;
const HEAL_PER_SECOND_CAP = 1.5;

const RARITY_ORDER = Object.freeze(["stellar", "prismatic", "gold", "silver"]);
const MULTISHOT_DAMAGE = 0.75;
const AURA_RADIUS = 110;
const SUPERNOVA_RADIUS = 260;
const STARFALL_INTERVAL = 4;
const SINGULARITY_INTERVAL = 9;
const SINGULARITY_TIME = 2.5;
const SINGULARITY_RADIUS = 190;
const CATACLYSM_INTERVAL = 10;
const MAX_EFFECTS = 64;

// Com a dificuldade maior, as raridades altas aparecem um pouco mais.
// Cartas raras são raras de verdade: Ouro começa em 12%, Prismático em 1% e
// Estelar só aparece depois do nível 10 (no máximo 2,5%).
function rollRarity(level, random, luck) {
  const stellar = Math.min(0.025, Math.max(0, (level - 10) * 0.0015) + luck * 0.1);
  const prismatic = Math.min(0.09, 0.008 + level * 0.003 + luck * 0.3);
  const gold = Math.min(0.3, 0.12 + level * 0.008 + luck * 0.6);
  const roll = random();
  if (roll < stellar) return "stellar";
  if (roll < stellar + prismatic) return "prismatic";
  if (roll < stellar + prismatic + gold) return "gold";
  return "silver";
}

// Conjunto de aprimoramentos de um operador e os efeitos que rodam sozinhos.
export class AugmentLoadout {
  owner;
  operatorId = "operator-01";
  picks = new Map();
  rerolls = START_REROLLS;
  pending = 0;
  offer = null;
  offerLevel = 1;
  effects = [];
  pets = [];
  #stats = null;
  #traitCounts = null;
  #offersWithoutEvolution = 0;
  #orbitAngle = 0;
  #orbitHits = new Map();
  #teslaTimer = 4;
  #meteorTimer = 6;
  #blizzardTimer = 8;
  #magnetTimer = 12;
  #shockwaveCooldown = 0;
  #adrenalineTimer = 0;
  #healBudget = HEAL_PER_SECOND_CAP;
  #meteors = [];
  #fires = [];
  #wells = [];
  #frenzy = 0;
  #frenzyTimer = 0;
  #novaKills = 0;
  #starfallTimer = 2;
  #singularityTimer = 5;
  #cataclysmTimer = 4;
  #auraTick = 0;
  // Quantas supernovas/cataclismos já explodiram (o som lê este contador).
  novaCount = 0;
  // Gatilhos e praga.
  #touched = new WeakSet();
  #shardKills = new WeakSet();
  #infections = new Map();
  #rhythmShots = 0;
  // Toda escolha vem de um nível ganho: a fila guarda qual nível cada escolha
  // representa (subir dois de uma vez mostra "NÍVEL 6" e depois "NÍVEL 7").
  #levelQueue = [];
  // Chefe derrotado: escolhas de arma na fila (evoluir a atual ou trocar por uma nova).
  #weaponPicks = 0;
  offerBonus = false;
  // Arma em uso; a evolução (nível da arma) continua quando ela é trocada.
  weaponId = "pulse-rifle";
  // Segundos que faltam para escolher; zerou, sai uma carta aleatória.
  offerTime = AUGMENT_PICK_TIME;
  // Nível do esquadrão (+10 de vida máxima por nível) e vida ganha com a Hipertrofia.
  #level = 1;
  #grownHealth = 0;
  #sinceHurt = 0;
  #reserveCooldown = 0;
  // Poções: efeitos temporários (id → segundos restantes) e quantas já bebeu.
  #buffs = new Map();
  buffsCollected = 0;
  lastBuff = null;
  #lastWave = 0;
  #enemyManager = null;
  #player = null;

  // Dispositivos de combate (granada, campo de pulso, laser, torreta...).
  gadgets = new Gadgets();

  constructor(owner = "host", operatorId = "operator-01") {
    this.owner = owner;
    this.operatorId = operatorId;
    this.weaponId = defaultWeaponFor(operatorId);
  }

  rank(id) { return this.picks.get(id) ?? 0; }

  // Quantos aprimoramentos diferentes de cada elemento (sinergia).
  get traitCounts() {
    if (!this.#traitCounts) {
      const counts = {};
      for (const id of this.picks.keys()) for (const trait of findAugment(id)?.traits ?? []) counts[trait] = (counts[trait] ?? 0) + 1;
      this.#traitCounts = counts;
    }
    return this.#traitCounts;
  }

  traitLevel(trait) {
    const count = this.traitCounts[trait] ?? 0;
    return (TRAITS[trait]?.tiers ?? []).filter((tier) => count >= tier.count).length;
  }

  get stats() {
    if (!this.#stats) {
      const stats = { ...BASE_STATS };
      for (const [id, rank] of this.picks) findAugment(id)?.stats(stats, rank);
      // Bônus de sinergia.
      const level = (trait) => this.traitLevel(trait);
      if (level("fogo") >= 1) stats.fireDamage += 0.25;
      if (level("fogo") >= 2) { stats.fireRadius += 0.35; stats.burnBoost += 0.5; }
      if (level("gelo") >= 1) stats.chillBonus += 0.15;
      if (level("gelo") >= 2) stats.chilledVulnerability += 0.25;
      if (level("eletrico") >= 1) stats.elecTargets += 1;
      if (level("eletrico") >= 2) { stats.elecDamage += 0.5; stats.elecStun = 0.3; }
      if (level("sangue") >= 1) stats.lifestealPct += 0.05;
      if (level("sangue") >= 2) stats.lowHpLifesteal = true;
      if (level("precisao") >= 1) stats.crit += 0.1;
      if (level("precisao") >= 2) stats.critMultiplier += 0.75;
      if (level("matilha") >= 1) stats.petPower += 0.3;
      if (level("matilha") >= 2) stats.petRate += 0.3;
      if (level("matilha") >= 3) stats.petBonusRank += 1;
      if (level("bastiao") >= 1) stats.armor += 0.1;
      if (level("bastiao") >= 2) stats.waveShield += 25;
      if (level("agilidade") >= 1) stats.speed += 0.08;
      if (level("agilidade") >= 2) stats.moveFireRate += 0.2;
      if (level("praga") >= 1) stats.virusDuration *= 1.5;
      if (level("praga") >= 2) stats.virusVulnerable = 0.2;
      this.#stats = stats;
    }
    return this.#stats;
  }

  #invalidate() { this.#stats = null; this.#traitCounts = null; }

  get count() { let total = 0; for (const rank of this.picks.values()) total += rank; return total; }

  // Ícones para o HUD e a tela de escolha.
  get summary() {
    return [...this.picks].map(([id, rank]) => {
      const augment = findAugment(id);
      return augment ? { id, rank, icon: augment.icon, rarity: augment.rarity, name: augment.name } : null;
    }).filter(Boolean);
  }

  // Sinergias com pelo menos 1 aprimoramento, para a tela de escolha.
  get synergies() {
    return Object.entries(this.traitCounts).map(([key, count]) => {
      const trait = TRAITS[key];
      return { key, name: trait.name, rgb: trait.rgb, count, tiers: trait.tiers.map((tier) => ({ ...tier, active: count >= tier.count })) };
    }).sort((a, b) => b.count - a.count);
  }

  // ---------- Escolha ----------

  // count níveis ganhos, terminando em "level".
  addLevels(count, level = 0) {
    const amount = Math.max(0, Math.floor(count));
    this.pending += amount;
    const top = Math.floor(Number(level) || 0);
    for (let i = amount - 1; i >= 0; i -= 1) this.#levelQueue.push(top > 0 ? top - i : 0);
  }

  // Chefe derrotado: uma escolha de arma (não conta como nível).
  queueWeaponPick() {
    this.#weaponPicks += 1;
    this.pending += 1;
  }

  // 5 cartas: evoluir a arma atual (se ainda não está no máximo) e armas novas.
  #rollWeaponOffer(random = Math.random, avoid = []) {
    const options = NEW_WEAPONS.filter((id) => id !== this.weaponId);
    const fresh = options.filter((id) => !avoid.includes(WEAPON_PREFIX + id));
    const pool = [...(fresh.length >= WEAPON_CARDS ? fresh : options)];
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const cards = pool.slice(0, WEAPON_CARDS).map((id) => WEAPON_PREFIX + id);
    // Arma no nível máximo: a carta de evolução vira mais uma arma.
    if (this.rank("evolucao") < MAX_WEAPON_LEVEL) cards.unshift("evolucao");
    else if (pool.length > WEAPON_CARDS) cards.push(WEAPON_PREFIX + pool[WEAPON_CARDS]);
    this.offer = cards;
    return this.offer;
  }
  // ---------- Poções (efeitos de 30 s) ----------
  // silent: efeito dado por habilidade (Injeção Adrenal), sem o aviso de poção bebida.
  addBuff(id, duration = POTION_DURATION, { silent = false } = {}) {
    if (!potionById(id)) return;
    this.#buffs.set(id, Math.max(this.#buffs.get(id) ?? 0, duration));
    if (silent) return;
    this.buffsCollected += 1;
    this.lastBuff = id;
  }

  get buffs() { return [...this.#buffs].map(([id, remaining]) => ({ id, remaining })); }
  #buffed(id) { return (this.#buffs.get(id) ?? 0) > 0; }
  // Multiplicador de dano das poções (Fúria).
  get #buffDamage() { return this.#buffed("furia") ? 2 : 1; }
  // Bradley: só dirige quem pegou "Motorista de Tanque"; o dano do tanque segue
  // os bônus gerais (Fúria, aprimoramentos de "todo o dano").
  get canDriveTank() { return this.rank("motorista") > 0; }
  // Reparador de Máquinas: único jeito de consertar o Bradley.
  get canRepairMachines() { return this.rank("reparador") > 0; }
  get vehicleDamageMultiplier() { return this.stats.allDamage * this.#buffDamage; }

  #ageBuffs(deltaTime) {
    for (const [id, remaining] of this.#buffs) {
      if (remaining - deltaTime <= 0) this.#buffs.delete(id);
      else this.#buffs.set(id, remaining - deltaTime);
    }
  }

  #available() {
    return AUGMENTS.filter((augment) => this.rank(augment.id) < augment.max && (!augment.requires || augment.requires(this)));
  }

  // Sorteia 3 cartas. A cada 5 níveis uma é Prismática; a Evolução da Arma
  // aparece com frequência e é garantida se ficar 2 ofertas sem aparecer.
  rollOffer(level, random = Math.random, avoid = [], keepBonus = false) {
    if (!keepBonus) {
      // Rerrolar não devolve o tempo: o relógio só começa em cartas novas.
      this.offerTime = AUGMENT_PICK_TIME;
      // Escolha de arma do chefe vem antes dos níveis na fila.
      if (this.#weaponPicks > 0) {
        this.#weaponPicks -= 1;
        this.offerBonus = "weapon";
        this.offerLevel = level;
        return this.#rollWeaponOffer(random, avoid);
      }
      const queued = this.#levelQueue.shift();
      if (queued > 0) level = queued;
      this.offerBonus = false;
    } else if (this.offerBonus === "weapon") return this.#rollWeaponOffer(random, avoid);
    const luck = this.stats.luck + (this.offerBonus ? 0.12 : 0);
    const available = this.#available();
    const fresh = available.filter((augment) => !avoid.includes(augment.id));
    const source = fresh.length >= 3 ? fresh : available;
    const regular = source.filter((augment) => augment.id !== "evolucao");
    const chosen = [];
    for (let slot = 0; slot < 3; slot += 1) {
      // Garantidas: Estelar a cada 20 níveis, Prismática a cada 10 e na escolha de chefe derrotado.
      const guaranteed = slot !== 0 ? null
        : level % 20 === 0 ? "stellar" : level % 10 === 0 ? "prismatic" : null;
      const rarity = guaranteed ?? rollRarity(level, random, luck);
      let pool = [];
      // Sem cartas da raridade sorteada: desce para a próxima (Estelar → Prismático → …).
      for (const candidate of RARITY_ORDER.slice(RARITY_ORDER.indexOf(rarity))) {
        pool = regular.filter((augment) => augment.rarity === candidate && !chosen.includes(augment));
        if (pool.length) break;
      }
      // Combos recém-liberados têm prioridade para aparecer.
      const combos = pool.filter((augment) => augment.combo);
      if (combos.length && random() < 0.5) pool = combos;
      if (!pool.length) pool = regular.filter((augment) => !chosen.includes(augment));
      if (!pool.length) break;
      chosen.push(pool[Math.floor(random() * pool.length)]);
    }
    const evolution = source.find((augment) => augment.id === "evolucao");
    if (evolution && (random() < 0.4 || this.#offersWithoutEvolution >= 2)) {
      const slot = chosen.length < 3 ? chosen.length : Math.floor(random() * chosen.length);
      chosen[slot] = evolution;
      this.#offersWithoutEvolution = 0;
    } else this.#offersWithoutEvolution += 1;
    for (let i = chosen.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
    }
    this.offerLevel = level;
    this.offer = chosen.length ? chosen.map((augment) => augment.id) : null;
    if (!this.offer) this.pending = Math.max(0, this.pending - 1);
    return this.offer;
  }

  choose(index, player) {
    const id = this.offer?.[index];
    // Arma nova: troca a arma e mantém o nível de evolução.
    if (typeof id === "string" && id.startsWith(WEAPON_PREFIX)) {
      const weapon = weaponById(id.slice(WEAPON_PREFIX.length));
      if (!weapon) return false;
      this.weaponId = weapon.id;
      this.offer = null;
      this.offerBonus = false;
      this.pending = Math.max(0, this.pending - 1);
      return true;
    }
    const augment = id ? findAugment(id) : null;
    if (!augment) return false;
    const rank = this.rank(id) + 1;
    this.picks.set(id, rank);
    this.#invalidate();
    this.offer = null;
    this.offerBonus = false;
    this.pending = Math.max(0, this.pending - 1);
    if (player) {
      this.apply(player, null);
      augment.onPick?.(player, rank, this);
    }
    this.#syncPets();
    return true;
  }

  reroll(random = Math.random) {
    if (!this.offer || this.rerolls <= 0) return false;
    const previous = this.offer;
    this.rerolls -= 1;
    this.#offersWithoutEvolution = Math.max(0, this.#offersWithoutEvolution - 1);
    this.rollOffer(this.offerLevel, random, previous, true);
    return true;
  }

  grantReroll() { this.rerolls = Math.min(MAX_REROLLS, this.rerolls + 1); }

  // Cartas prontas para a tela: dados do aprimoramento + nível que vai ganhar,
  // sinergias que a carta ajuda e o que o combo exige.
  offerCards() {
    const counts = this.traitCounts;
    const weaponLevel = this.rank("evolucao");
    return (this.offer ?? []).map((id) => {
      if (id.startsWith(WEAPON_PREFIX)) {
        const weapon = weaponById(id.slice(WEAPON_PREFIX.length));
        return {
          id, weaponId: weapon.id, name: weapon.name, rarity: "weapon", tag: weapon.group ?? "ARMA NOVA", icon: weapon.icon,
          text: weapon.description, totalText: weaponSummary(weapon),
          note: weaponLevel > 0 ? `Mantém a evolução: entra no nível ${weaponLevel}.` : "Troca a arma atual.",
          nextRank: weaponLevel, traitChips: [],
        };
      }
      const augment = findAugment(id);
      const next = this.rank(id) + 1;
      const card = { ...augment, nextRank: next, totalText: augment.total(next) };
      if (augment.id === "evolucao") {
        const step = nextEvolution(this.weaponId, this.rank(id));
        card.name = step?.evolve ? step.name : `${step?.baseName ?? "Arma"} +${next}`;
        card.text = step?.text ?? "";
        card.evolve = step?.evolve === true;
        card.totalText = step?.evolve ? "Nova forma da arma" : `Arma nível ${next} de ${MAX_WEAPON_LEVEL}`;
      }
      const isNew = this.rank(id) === 0;
      card.traitChips = (augment.traits ?? []).map((trait) => {
        const info = TRAITS[trait];
        const before = counts[trait] ?? 0;
        const after = before + (isNew ? 1 : 0);
        const nextTier = info.tiers.find((tier) => tier.count > before);
        return { name: info.name, rgb: info.rgb, count: after, goal: nextTier?.count ?? info.tiers[info.tiers.length - 1].count, unlocks: nextTier && after >= nextTier.count ? nextTier.text : null };
      });
      return card;
    });
  }

  // ---------- Efeitos nos números do operador ----------

  apply(player, abilities, level = this.#level) {
    const stats = this.stats;
    this.#player = player;
    this.#level = Math.max(1, Math.floor(level) || 1);
    // Vida: base + 10 por nível do esquadrão + aprimoramentos (fixos e em %).
    const base = MAX_HEALTH + LEVEL_HEALTH * (this.#level - 1) + stats.maxHealth + this.#grownHealth;
    player.maxHealth = Math.round(base * (1 + stats.healthPct));
    if (player.health > player.maxHealth) player.health = player.maxHealth;
    player.speedMultiplier = stats.speed * (this.#adrenalineTimer > 0 ? 1.2 : 1) * (this.#buffed("pressa") ? 1.4 : 1);
    player.damageTakenMultiplier = (1 - Math.min(0.6, stats.armor)) * (this.#buffed("blindagem") ? 0.5 : 1);
    player.xpGain = stats.xp * (this.#buffed("sabedoria") ? 1.5 : 1) * (this.#buffed("gravidade") ? 1.25 : 1);
    player.magnetMultiplier = stats.magnet * (this.#buffed("gravidade") ? 4 : 1);
    player.orbHeal = stats.orbHeal;
    player.onHurt = (amount, shieldBroken) => this.#onHurt(amount, shieldBroken);
    // Dano do personagem: nível × bônus gerais (aprimoramentos "todo dano" e poção de fúria).
    this.#attackDamage = attackDamageAt(this.#level) * stats.allDamage * this.#buffDamage;
    if (abilities) {
      abilities.cooldownRate = stats.cooldownRate * (this.#buffed("foco") ? 2 : 1);
      // Poder de habilidade (multiplica o dano final das habilidades) e o Dano.
      abilities.damageMultiplier = stats.abilityDamage;
      abilities.attackDamage = this.#attackDamage;
    }
    const missing = player.maxHealth > 0 ? 1 - Math.max(0, player.health) / player.maxHealth : 0;
    player.attributes = {
      level: this.#level,
      damage: this.#attackDamage,
      weaponBonus: stats.weaponDamage * (1 + stats.berserk * Math.max(0, Math.min(1, missing))),
      power: stats.abilityDamage,
      fireRate: stats.fireRate * (this.#adrenalineTimer > 0 ? 1.2 : 1) * (1 + this.#frenzy) * (this.#buffed("pressa") ? 1.3 : 1),
      crit: stats.crit + (this.#buffed("aguia") ? 0.4 : 0),
      critMultiplier: stats.critMultiplier,
      cooldown: abilities?.cooldownRate ?? stats.cooldownRate,
      armor: 1 - player.damageTakenMultiplier,
      lifesteal: stats.lifestealPct,
    };
  }

  #attackDamage = BASE_ATTACK;
  get attackDamage() { return this.#attackDamage; }

  weaponModifiers(base, player) {
    const stats = this.stats;
    const missing = player.maxHealth > 0 ? 1 - Math.max(0, player.health) / player.maxHealth : 0;
    const berserk = 1 + stats.berserk * Math.max(0, Math.min(1, missing));
    const rush = this.#adrenalineTimer > 0 ? 1.2 : 1;
    const moving = player.moving && stats.moveFireRate > 0 ? 1 + stats.moveFireRate : 1;
    return {
      ...base,
      // A arma atira uma fração do Dano: cresce com o nível e os bônus gerais.
      damage: (base.damage ?? 1) * stats.weaponDamage * berserk * (this.#attackDamage / BASE_ATTACK),
      fireRate: (base.fireRate ?? 1) * stats.fireRate * rush * moving * (1 + this.#frenzy) * (this.#buffed("pressa") ? 1.3 : 1),
      multishot: stats.multishot + (base.multishot ?? 0),
      multishotDamage: MULTISHOT_DAMAGE,
      range: stats.range * (base.range ?? 1),
      critChance: stats.crit + (this.#buffed("aguia") ? 0.4 : 0) + (base.critChance ?? 0),
      critMultiplier: stats.critMultiplier,
      execute: stats.execute,
      giant: stats.giant,
      echo: stats.echo,
      echoCrit: stats.echoCrit,
      farBonus: stats.farBonus,
      bonusPierce: stats.pierce + (base.bonusPierce ?? 0),
      weaponLevel: stats.weaponLevel,
      owner: this.owner,
      // Acerto da arma: efeito do operador (Égide cura) e depois o dos aprimoramentos.
      onHit: (enemy, damage, crit, evolution, weaponId) => { base.onHit?.(enemy, damage, crit, evolution, weaponId); this.#onWeaponHit(enemy, damage, crit); },
      onFire: (player) => this.#onWeaponFire(player),
    };
  }

  // ---------- Reações (anfitrião) ----------

  #heal(amount) {
    const player = this.#player;
    if (!player || player.health <= 0 || !(amount > 0)) return;
    const stats = this.stats;
    const room = player.maxHealth - player.health;
    player.heal(amount);
    // Pacto de Sangue: o que passa do máximo vira escudo.
    if (stats.overheal > 0 && amount > room) {
      const extra = Math.min(amount - room, Math.max(0, stats.overheal - player.shield));
      if (extra > 0) player.addShield(extra);
    }
  }

  // Roubo de vida: chamado para cada dano causado por este operador.
  onDamageDealt(amount) {
    const stats = this.stats;
    if (stats.lifestealPct <= 0 || !this.#player) return;
    const low = stats.lowHpLifesteal && this.#player.health < this.#player.maxHealth * 0.5 ? 2 : 1;
    const heal = Math.min(this.#healBudget, amount * stats.lifestealPct * low);
    if (heal <= 0) return;
    this.#healBudget -= heal;
    this.#heal(heal);
  }

  #onWeaponHit(enemy, damage, crit = false) {
    const stats = this.stats;
    // Gatilho de Marca: o primeiro acerto em cada inimigo deixa ele vulnerável.
    if (stats.firstMark > 0 && !this.#touched.has(enemy)) {
      this.#touched.add(enemy);
      if (!enemy.dead) {
        enemy.applyDamageTakenMultiplier(1 + stats.firstMark, 4, "gatilho-marca");
        this.#effect("mark", enemy.x, enemy.y, 0, 0, enemy.radius + 10, 0.6, "255,214,120");
      }
    }
    if (stats.virus > 0) this.#infect(enemy);
    // Gatilho de Arco: crítico solta um arco elétrico.
    if (crit && stats.critArc > 0 && this.#enemyManager) {
      const near = (this.#enemyManager.targets ?? [])
        .filter((other) => other !== enemy && Math.hypot(other.x - enemy.x, other.y - enemy.y) <= 170)
        .sort((a, b) => Math.hypot(a.x - enemy.x, a.y - enemy.y) - Math.hypot(b.x - enemy.x, b.y - enemy.y))
        .slice(0, 1 + 2 * stats.critArc + stats.elecTargets);
      for (const other of near) {
        this.#hurt(other, damage * 0.6 * stats.elecDamage);
        if (stats.elecStun) other.applyStun(stats.elecStun);
        this.#effect("zap", enemy.x, enemy.y, other.x, other.y, 0, 0.25, "160,230,255");
      }
    }
    if (enemy.dead) return;
    if (stats.burnOnHit > 0) this.#burn(enemy, stats.burnOnHit, 3);
    if (stats.chillOnHit > 0) this.#chill(enemy, stats.chillOnHit, 2);
    if (stats.conduct > 0 && Math.random() < stats.conduct && this.#enemyManager) {
      const targets = (this.#enemyManager.targets ?? [])
        .filter((other) => other !== enemy && Math.hypot(other.x - enemy.x, other.y - enemy.y) <= 150)
        .sort((a, b) => Math.hypot(a.x - enemy.x, a.y - enemy.y) - Math.hypot(b.x - enemy.x, b.y - enemy.y))
        .slice(0, 2 + stats.elecTargets);
      for (const other of targets) {
        this.#hurt(other, damage * 0.5 * stats.elecDamage);
        if (stats.elecStun) other.applyStun(stats.elecStun);
        this.#effect("zap", enemy.x, enemy.y, other.x, other.y, 0, 0.25, "125,220,255");
      }
    }
  }

  // Gatilho de Ritmo: a cada N disparos, estilhaços em volta do operador.
  #onWeaponFire(player) {
    const stats = this.stats;
    if (stats.rhythm <= 0 || !player) return;
    this.#rhythmShots += 1;
    if (this.#rhythmShots < 10 - 2 * stats.rhythm) return;
    this.#rhythmShots = 0;
    const wave = this.#enemyManager?.wave ?? 1;
    this.#shards(player.x, player.y, 6 + 2 * stats.rhythm, 5 * (1 + 0.1 * (wave - 1)) * stats.abilityDamage, Math.random() * TAU, "120,255,190");
  }

  // Estilhaços em linha reta a partir de um ponto; cada um atravessa 2 inimigos.
  #shards(x, y, count, damage, offset = 0, rgb = "255,220,170") {
    const targets = this.#enemyManager?.targets ?? [];
    const length = 210;
    for (let i = 0; i < count; i += 1) {
      const angle = offset + (i / count) * TAU;
      const dx = Math.cos(angle); const dy = Math.sin(angle);
      const hits = [];
      for (const enemy of targets) {
        if (enemy.dead) continue;
        const ex = enemy.x - x; const ey = enemy.y - y;
        const along = ex * dx + ey * dy;
        if (along < 0 || along > length + enemy.radius) continue;
        if (Math.abs(ex * dy - ey * dx) > enemy.radius + 6) continue;
        hits.push({ enemy, along });
      }
      hits.sort((a, b) => a.along - b.along);
      for (const { enemy } of hits.slice(0, 2)) {
        this.#hurt(enemy, damage);
        if (enemy.dead) this.#shardKills.add(enemy);
      }
      this.#effect("shard", x, y, x + dx * length, y + dy * length, 0, 0.28, rgb);
    }
  }

  // Nanovírus: infecta (ou renova a infecção); o dano é contado em update().
  #infect(enemy) {
    const stats = this.stats;
    if (!enemy || enemy.dead || enemy.isAlly || stats.virus <= 0) return;
    const duration = stats.virusDuration;
    const current = this.#infections.get(enemy);
    if (current) current.timer = duration;
    else this.#infections.set(enemy, { timer: duration, tick: 0.5 });
    enemy.infectTimer = duration;
    if (stats.virusVulnerable > 0) enemy.applyDamageTakenMultiplier(1 + stats.virusVulnerable, duration, "praga");
  }

  #updateInfections(deltaTime, scale) {
    if (!this.#infections.size) return;
    const stats = this.stats;
    for (const [enemy, infection] of this.#infections) {
      if (enemy.dead || enemy.removed) { this.#infections.delete(enemy); continue; }
      infection.timer -= deltaTime;
      infection.tick -= deltaTime;
      enemy.infectTimer = Math.max(enemy.infectTimer, infection.timer);
      if (infection.tick <= 0) {
        infection.tick = 0.5;
        this.#hurt(enemy, stats.virus * stats.virusBoost * 0.5 * scale);
      }
      if (infection.timer <= 0) this.#infections.delete(enemy);
    }
  }

  #onHurt(amount, shieldBroken) {
    const stats = this.stats;
    const player = this.#player;
    const enemies = this.#enemyManager;
    this.#sinceHurt = 0;
    // Coração Reserva: cura de emergência abaixo de 30% da vida.
    if (player && stats.reserveHeal > 0 && this.#reserveCooldown <= 0 && player.health > 0 && player.health < player.maxHealth * 0.3) {
      this.#reserveCooldown = 40;
      this.#heal(player.maxHealth * stats.reserveHeal);
      this.#effect("wave", player.x, player.y, 0, 0, 110, 0.6, "120,255,160");
    }
    if (!player || !enemies) return;
    if (stats.thorns > 0) {
      const wave = enemies.wave ?? 1;
      for (const enemy of enemies.targets ?? []) {
        if (Math.hypot(enemy.x - player.x, enemy.y - player.y) <= 90 + enemy.radius) this.#hurt(enemy, stats.thorns * (1 + 0.1 * (wave - 1)));
      }
      this.#effect("bite", player.x, player.y, 0, 0, 70, 0.3, "170,195,215");
    }
    if (shieldBroken && stats.shockwave > 0 && this.#shockwaveCooldown <= 0) {
      this.#shockwaveCooldown = 4;
      const wave = enemies.wave ?? 1;
      for (const enemy of enemies.targets ?? []) {
        const dx = enemy.x - player.x; const dy = enemy.y - player.y; const d = Math.hypot(dx, dy);
        if (d > 150 + enemy.radius) continue;
        this.#hurt(enemy, stats.shockwave * (1 + 0.1 * (wave - 1)));
        if (d > 0) { enemy.x += (dx / d) * 70; enemy.y += (dy / d) * 70; }
      }
      this.#effect("wave", player.x, player.y, 0, 0, 150, 0.5, "120,220,255");
    }
  }

  #chill(enemy, amount, duration) {
    const stats = this.stats;
    enemy.applyChill?.(amount + stats.chillBonus, duration);
    if (stats.chilledVulnerability > 0) enemy.applyDamageTakenMultiplier(1 + stats.chilledVulnerability, duration, "gelo");
  }

  #burn(enemy, dps, duration) {
    const stats = this.stats;
    enemy.applyBurn?.(dps * stats.fireDamage * stats.burnBoost * stats.allDamage, duration, this.owner, "fire");
  }

  #hurt(enemy, amount, fire = false) {
    if (!enemy || enemy.dead || enemy.removed || enemy.isAlly || !(amount > 0)) return;
    const stats = this.stats;
    enemy.takeDamage(amount * stats.allDamage * this.#buffDamage * (fire ? stats.fireDamage : 1), { owner: this.owner });
  }

  // ---------- Efeitos automáticos (anfitrião) ----------

  // Nível de cada dispositivo de combate (para agir e para desenhar).
  get gadgetRanks() {
    const stats = this.stats;
    return {
      grenade: stats.gGrenade, pulse: stats.gPulse, orbital: stats.gOrbital, nova: stats.gNova, laser: stats.gLaser,
      arc: stats.gArc, blade: stats.gBlade, turret: stats.gTurret, mines: stats.gMines, drone: stats.gDrone,
    };
  }

  update(deltaTime, player, enemyManager, squad = null) {
    this.#player = player;
    this.#enemyManager = enemyManager;
    this.#age(deltaTime);
    this.#ageBuffs(deltaTime);
    this.#orbitAngle = (this.#orbitAngle + ORBIT_SPEED * deltaTime) % TAU;
    this.#healBudget = Math.min(HEAL_PER_SECOND_CAP, this.#healBudget + HEAL_PER_SECOND_CAP * deltaTime);
    this.#shockwaveCooldown = Math.max(0, this.#shockwaveCooldown - deltaTime);
    this.#adrenalineTimer = Math.max(0, this.#adrenalineTimer - deltaTime);
    // Frenesi: o bônus fica 4 s depois do último abate e então vai sumindo.
    this.#frenzyTimer = Math.max(0, this.#frenzyTimer - deltaTime);
    if (this.#frenzyTimer <= 0) this.#frenzy = Math.max(0, this.#frenzy - deltaTime * 0.25);
    if (!player || !enemyManager) return;
    const stats = this.stats;
    const wave = enemyManager.wave ?? 1;
    const scale = (1 + 0.1 * (wave - 1)) * stats.abilityDamage;
    const targets = enemyManager.targets ?? [];
    const obstacles = enemyManager.obstacles ?? null;
    const visible = (from, enemy, range) => Math.hypot(enemy.x - from.x, enemy.y - from.y) <= range && (!obstacles || obstacles.lineClear(from, enemy, 2));
    this.#updateFires(deltaTime, targets, scale);
    this.#updateInfections(deltaTime, scale);
    this.#updateMeteors(deltaTime, targets);
    this.#updateWells(deltaTime, targets, scale);
    this.#updatePets(deltaTime, player, targets, visible, wave);
    this.gadgets.owner = this.owner;
    this.gadgets.update(deltaTime, {
      player, targets, obstacles, ranks: this.gadgetRanks, scale, elec: stats.elecDamage,
      hurt: (enemy, amount) => this.#hurt(enemy, amount), squad,
    });
    if (player.health <= 0) return;

    if (stats.regen > 0) this.#heal(stats.regen * deltaTime);
    if (stats.regenPct > 0) this.#heal(player.maxHealth * stats.regenPct * deltaTime);
    // Medula Regenerativa: só regenera depois de 3 s sem levar dano.
    this.#sinceHurt += deltaTime;
    this.#reserveCooldown = Math.max(0, this.#reserveCooldown - deltaTime);
    if (stats.restRegen > 0 && this.#sinceHurt >= 3) this.#heal(player.maxHealth * stats.restRegen * deltaTime);
    if (wave !== this.#lastWave) {
      if (this.#lastWave !== 0 && stats.waveShield > 0) player.addShield(stats.waveShield);
      // Coração Estelar: vida cheia no começo de cada wave.
      if (this.#lastWave !== 0 && stats.waveHeal) this.#heal(player.maxHealth);
      this.#lastWave = wave;
    }
    this.#updateStellar(deltaTime, player, targets, scale, enemyManager);

    if (stats.magnetPulse > 0) {
      this.#magnetTimer -= deltaTime;
      if (this.#magnetTimer <= 0) {
        this.#magnetTimer = stats.magnetPulse;
        enemyManager.attractAllOrbs?.();
        this.#effect("wave", player.x, player.y, 0, 0, 120, 0.6, "120,236,255");
      }
    }

    if (stats.tesla > 0) {
      this.#teslaTimer -= deltaTime;
      if (this.#teslaTimer <= 0) {
        this.#teslaTimer = stats.teslaInterval;
        const near = targets.filter((enemy) => visible(player, enemy, 300))
          .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))
          .slice(0, 2 + stats.tesla + stats.elecTargets);
        const hit = new Set();
        const damage = (3 + 2 * stats.tesla) * scale * stats.elecDamage;
        for (const enemy of near) {
          this.#zap(enemy, damage, player.x, player.y - 20, hit);
          // Tempestade Elétrica: o raio continua saltando.
          let from = enemy;
          for (let jump = 0; jump < stats.teslaJumps; jump += 1) {
            const next = targets.find((other) => !hit.has(other) && Math.hypot(other.x - from.x, other.y - from.y) <= 140);
            if (!next) break;
            this.#zap(next, damage * 0.7, from.x, from.y, hit);
            from = next;
          }
        }
      }
    }

    if (stats.blizzard > 0) {
      this.#blizzardTimer -= deltaTime;
      if (this.#blizzardTimer <= 0) {
        this.#blizzardTimer = 8;
        for (const enemy of targets) {
          if (Math.hypot(enemy.x - player.x, enemy.y - player.y) > 230 + enemy.radius) continue;
          this.#hurt(enemy, 6 * scale);
          enemy.applyStun(1);
          this.#chill(enemy, 0.4, 3);
        }
        this.#effect("frostwave", player.x, player.y, 0, 0, 230, 0.7, "150,215,255");
      }
    }

    if (stats.meteor > 0) {
      this.#meteorTimer -= deltaTime;
      if (this.#meteorTimer <= 0) {
        const candidates = targets.filter((enemy) => Math.hypot(enemy.x - player.x, enemy.y - player.y) <= 460)
          .sort((a, b) => b.maxHealth - a.maxHealth).slice(0, stats.meteorCount);
        if (candidates.length) {
          this.#meteorTimer = 6;
          const radius = 95 * stats.fireRadius;
          candidates.forEach((target, index) => {
            this.#meteors.push({ x: target.x, y: target.y, timer: 0.65 + index * 0.18, damage: 22 * scale, radius, fire: stats.meteorFire });
            this.#effect("meteor", target.x, target.y, 0, 0, radius, 1.15 + index * 0.18, "205,160,255");
          });
        } else this.#meteorTimer = 0.5;
      }
    }

    if (stats.orbitals > 0) {
      for (const [enemy, timer] of this.#orbitHits) {
        if (timer - deltaTime <= 0 || enemy.dead) this.#orbitHits.delete(enemy);
        else this.#orbitHits.set(enemy, timer - deltaTime);
      }
      for (const blade of this.#blades(player, stats.orbitals)) {
        for (const enemy of targets) {
          if (this.#orbitHits.has(enemy)) continue;
          if (Math.hypot(enemy.x - blade.x, enemy.y - blade.y) > enemy.radius + 14) continue;
          this.#hurt(enemy, 2.2 * scale);
          if (stats.bladeHeal > 0) this.#heal(stats.bladeHeal);
          this.#orbitHits.set(enemy, 0.45);
          this.#effect("slash", enemy.x, enemy.y, 0, 0, 18, 0.2, stats.bladeHeal > 0 ? "255,90,110" : "205,160,255");
        }
      }
    }
  }

  // Meteoros e estrelas: o dano chega quando o rastro toca o chão.
  #updateMeteors(deltaTime, targets) {
    if (!this.#meteors.length) return;
    for (const meteor of this.#meteors) {
      meteor.timer -= deltaTime;
      if (meteor.timer > 0) continue;
      for (const enemy of targets) if (Math.hypot(enemy.x - meteor.x, enemy.y - meteor.y) <= meteor.radius + enemy.radius) this.#hurt(enemy, meteor.damage, meteor.burn !== false);
      if (meteor.fire) this.#addFire(meteor.x, meteor.y, meteor.radius * 0.8, 2.5);
    }
    this.#meteors = this.#meteors.filter((meteor) => meteor.timer > 0);
  }

  // Aprimoramentos de área novos: aura, chuva estelar, singularidade e cataclismo.
  #updateStellar(deltaTime, player, targets, scale, enemyManager) {
    const stats = this.stats;
    if (stats.aura > 0) {
      this.#auraTick -= deltaTime;
      if (this.#auraTick <= 0) {
        this.#auraTick = 0.5;
        const radius = AURA_RADIUS * stats.fireRadius;
        for (const enemy of targets) {
          if (Math.hypot(enemy.x - player.x, enemy.y - player.y) <= radius + enemy.radius) this.#hurt(enemy, 1.5 * stats.aura * scale, true);
        }
      }
    }
    if (stats.starfall > 0) {
      this.#starfallTimer -= deltaTime;
      if (this.#starfallTimer <= 0) {
        const near = targets.filter((enemy) => Math.hypot(enemy.x - player.x, enemy.y - player.y) <= 520);
        if (near.length) {
          this.#starfallTimer = STARFALL_INTERVAL;
          for (let i = 0; i < stats.starfall; i += 1) {
            const target = near[Math.floor(Math.random() * near.length)];
            const x = target.x + (Math.random() - 0.5) * 30; const y = target.y + (Math.random() - 0.5) * 30;
            this.#meteors.push({ x, y, timer: 0.55 + i * 0.12, damage: 12 * scale, radius: 70, burn: false });
            this.#effect("meteor", x, y, 0, 0, 70, 1.05 + i * 0.12, "255,214,120");
          }
        } else this.#starfallTimer = 0.5;
      }
    }
    if (stats.singularity > 0) {
      this.#singularityTimer -= deltaTime;
      if (this.#singularityTimer <= 0) {
        const center = this.#densestGroup(player, targets);
        if (center) {
          this.#singularityTimer = SINGULARITY_INTERVAL;
          this.#wells.push({ x: center.x, y: center.y, timer: SINGULARITY_TIME, tick: 0, damage: 3 * scale });
          this.#effect("singularity", center.x, center.y, 0, 0, SINGULARITY_RADIUS, SINGULARITY_TIME + 0.35, "170,110,255");
        } else this.#singularityTimer = 1;
      }
    }
    if (stats.cataclysm > 0) {
      this.#cataclysmTimer -= deltaTime;
      if (this.#cataclysmTimer <= 0) {
        const near = targets.filter((enemy) => Math.hypot(enemy.x - player.x, enemy.y - player.y) <= 720);
        if (near.length) {
          this.#cataclysmTimer = CATACLYSM_INTERVAL;
          this.novaCount += 1;
          const shuffled = near.sort(() => Math.random() - 0.5);
          const radius = 90 * stats.fireRadius;
          for (let i = 0; i < stats.cataclysm; i += 1) {
            const target = shuffled[i % shuffled.length];
            const spread = i < shuffled.length ? 10 : 90;
            const x = target.x + (Math.random() - 0.5) * spread; const y = target.y + (Math.random() - 0.5) * spread;
            this.#meteors.push({ x, y, timer: 0.6 + i * 0.07, damage: 30 * scale, radius });
            this.#effect("meteor", x, y, 0, 0, radius, 1.1 + i * 0.07, "255,120,80");
          }
        } else this.#cataclysmTimer = 1;
      }
    }
    void enemyManager;
  }

  // Ponto com mais inimigos por perto (para a singularidade).
  #densestGroup(player, targets) {
    const near = targets.filter((enemy) => Math.hypot(enemy.x - player.x, enemy.y - player.y) <= 480);
    if (near.length < 3) return near[0] ?? null;
    const sample = near.length > 40 ? near.sort(() => Math.random() - 0.5).slice(0, 40) : near;
    let best = null; let bestCount = 0;
    for (const candidate of sample) {
      let count = 0;
      for (const other of near) if (Math.hypot(other.x - candidate.x, other.y - candidate.y) <= 140) count += 1;
      if (count > bestCount) { bestCount = count; best = candidate; }
    }
    return best ? { x: best.x, y: best.y } : null;
  }

  // Buraco negro: puxa, fere a cada 0,5 s e implode no fim.
  #updateWells(deltaTime, targets, scale) {
    if (!this.#wells.length) return;
    for (const well of this.#wells) {
      well.timer -= deltaTime;
      well.tick -= deltaTime;
      const hurt = well.tick <= 0;
      if (hurt) well.tick = 0.5;
      for (const enemy of targets) {
        const dx = well.x - enemy.x; const dy = well.y - enemy.y; const d = Math.hypot(dx, dy);
        if (d > SINGULARITY_RADIUS + enemy.radius) continue;
        if (d > 8) {
          const pull = (enemy.type === "boss" ? 30 : 170) * (1 - (d / (SINGULARITY_RADIUS + enemy.radius)) * 0.5) * deltaTime;
          enemy.x += (dx / d) * Math.min(pull, d - 6); enemy.y += (dy / d) * Math.min(pull, d - 6);
        }
        if (hurt) this.#hurt(enemy, well.damage);
      }
      if (well.timer <= 0) {
        for (const enemy of targets) if (Math.hypot(enemy.x - well.x, enemy.y - well.y) <= 120 + enemy.radius) this.#hurt(enemy, 10 * scale);
        this.#effect("boom", well.x, well.y, 0, 0, 120, 0.45, "170,110,255");
      }
    }
    this.#wells = this.#wells.filter((well) => well.timer > 0);
  }

  #zap(enemy, damage, fromX, fromY, hit) {
    const stats = this.stats;
    hit.add(enemy);
    this.#hurt(enemy, damage);
    if (stats.elecStun) enemy.applyStun(stats.elecStun);
    this.#effect("zap", fromX, fromY, enemy.x, enemy.y, 0, 0.32, "125,220,255");
  }

  #addFire(x, y, radius, duration) {
    this.#fires.push({ x, y, radius, timer: duration, tick: 0 });
    this.#effect("flames", x, y, 0, 0, radius, duration, "255,140,60");
  }

  #updateFires(deltaTime, targets, scale) {
    for (const fire of this.#fires) {
      fire.timer -= deltaTime;
      fire.tick -= deltaTime;
      if (fire.tick > 0) continue;
      fire.tick = 0.5;
      for (const enemy of targets) {
        if (Math.hypot(enemy.x - fire.x, enemy.y - fire.y) <= fire.radius + enemy.radius) this.#hurt(enemy, this.stats.groundFire * 0.5 * scale + 0.5, true);
      }
    }
    this.#fires = this.#fires.filter((fire) => fire.timer > 0);
  }

  #syncPets() {
    const stats = this.stats;
    for (const id of PET_AUGMENTS) {
      const rank = this.rank(id);
      if (!rank) continue;
      const type = findAugment(id).pet;
      let pet = this.pets.find((item) => item.type === type);
      if (!pet) { pet = new Pet(type, this.pets.length); this.pets.push(pet); }
      pet.rank = Math.min(4, rank + stats.petBonusRank);
    }
  }

  #updatePets(deltaTime, player, targets, visible, wave) {
    if (!this.pets.length) return;
    this.#syncPets();
    const stats = this.stats;
    const context = {
      player, targets, visible, wave,
      power: stats.petPower * stats.abilityDamage,
      rate: stats.petRate,
      hurt: (enemy, amount, fire = false) => this.#hurt(enemy, amount, fire),
      effect: (kind, x, y, x2, y2, radius, duration, rgb) => this.#effect(kind, x, y, x2, y2, radius, duration, rgb),
      heal: (amount) => this.#heal(amount),
      shield: (amount) => player.addShield(amount),
      chill: (enemy, amount, duration) => this.#chill(enemy, amount, duration),
      burn: (enemy, dps, duration) => this.#burn(enemy, dps, duration),
    };
    for (const pet of this.pets) pet.update(deltaTime, context);
  }

  // Chamado quando um inimigo que este operador acertou por último cai.
  onKill(enemy, player, enemyManager) {
    const stats = this.stats;
    this.#player = player;
    this.#enemyManager = enemyManager;
    if (stats.killHeal > 0 && player?.health > 0) this.#heal(stats.killHeal);
    // Poção Sede de Sangue: abate cura 4% da vida máxima.
    if (this.#buffed("sede") && player?.health > 0) this.#heal(player.maxHealth * 0.04);
    // Hipertrofia Estelar: vida máxima cresce a cada abate.
    if (stats.killGrowth > 0 && this.#grownHealth < GROWTH_CAP) {
      this.#grownHealth = Math.min(GROWTH_CAP, this.#grownHealth + stats.killGrowth);
      if (player) { this.apply(player, null); player.heal(stats.killGrowth); }
    }
    if (stats.adrenaline > 0) this.#adrenalineTimer = 2 + (stats.adrenaline - 1);
    if (stats.frenzy > 0) {
      this.#frenzy = Math.min(0.5 * stats.frenzy, this.#frenzy + 0.05 * stats.frenzy);
      this.#frenzyTimer = 4;
    }
    const waveScale = 1 + 0.1 * ((enemyManager?.wave ?? 1) - 1);
    // Gatilho de Estilhaços (estilhaço que abate não solta outros: sem reação em cadeia infinita).
    if (stats.killShards > 0 && enemyManager && !this.#shardKills.has(enemy)) {
      this.#shards(enemy.x, enemy.y, 2 + 2 * stats.killShards, 4 * waveScale * stats.abilityDamage, Math.PI / 4);
    }
    // Praga: a infecção pula para os vizinhos; na Pandemia, o infectado estoura em esporos.
    if (this.#infections.has(enemy) && enemyManager) {
      this.#infections.delete(enemy);
      const near = (enemyManager.targets ?? [])
        .filter((other) => other !== enemy && !this.#infections.has(other) && Math.hypot(other.x - enemy.x, other.y - enemy.y) <= 170)
        .sort((a, b) => Math.hypot(a.x - enemy.x, a.y - enemy.y) - Math.hypot(b.x - enemy.x, b.y - enemy.y))
        .slice(0, stats.virusJumps);
      for (const other of near) {
        this.#infect(other);
        this.#effect("zap", enemy.x, enemy.y, other.x, other.y, 0, 0.3, "150,240,100");
      }
      if (stats.virusSpores) {
        for (const other of enemyManager.targets ?? []) {
          if (other !== enemy && Math.hypot(other.x - enemy.x, other.y - enemy.y) <= 90 + other.radius) this.#hurt(other, 5 * waveScale * stats.abilityDamage);
        }
        this.#effect("boom", enemy.x, enemy.y, 0, 0, 90, 0.4, "130,230,90");
      }
    }
    // Exército Reanimado: chance de o abatido voltar lutando do seu lado.
    if (stats.raise > 0 && enemyManager && enemy.type !== "boss" && !enemy.summoned && Math.random() < stats.raise) {
      const summoned = (enemyManager.allTargets ?? []).filter((other) => other.summoned && other.isAlly).length;
      if (summoned < 8) enemyManager.raiseAlly?.(enemy, 10);
    }
    // Supernova: a cada 25 abates, explosão enorme ao redor do operador.
    if (stats.supernova > 0 && player?.health > 0 && enemyManager) {
      this.#novaKills += 1;
      if (this.#novaKills >= stats.supernova) {
        this.#novaKills = 0;
        this.novaCount += 1;
        const wave = enemyManager.wave ?? 1;
        const radius = SUPERNOVA_RADIUS * stats.fireRadius;
        const damage = 25 * (1 + 0.1 * (wave - 1)) * stats.abilityDamage;
        for (const other of enemyManager.targets ?? []) {
          const dx = other.x - player.x; const dy = other.y - player.y; const d = Math.hypot(dx, dy);
          if (d > radius + other.radius) continue;
          this.#hurt(other, damage, true);
          if (d > 0 && other.type !== "boss") { const push = 90 * (1 - d / (radius + other.radius)); other.x += (dx / d) * push; other.y += (dy / d) * push; }
        }
        this.#effect("nova", player.x, player.y, 0, 0, radius, 0.7, "255,190,90");
      }
    }
    if (stats.explosion > 0 && enemyManager) {
      const radius = (70 + 15 * stats.explosion) * stats.fireRadius;
      const wave = enemyManager.wave ?? 1;
      const damage = (2 + enemy.maxHealth * 0.08) * stats.explosion * stats.abilityDamage * (1 + 0.05 * (wave - 1));
      this.#effect("boom", enemy.x, enemy.y, 0, 0, radius, 0.42, "255,140,60");
      for (const other of enemyManager.targets ?? []) {
        if (other === enemy) continue;
        if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= radius + other.radius) this.#hurt(other, damage, true);
      }
      if (stats.groundFire > 0) this.#addFire(enemy.x, enemy.y, radius * 0.7, 3);
    }
  }

  #blades(player, count) {
    const blades = [];
    for (let i = 0; i < count; i += 1) {
      const angle = this.#orbitAngle + (i / count) * TAU;
      blades.push({ x: player.x + Math.cos(angle) * ORBIT_RADIUS, y: player.y - 8 + Math.sin(angle) * ORBIT_RADIUS * 0.62, angle });
    }
    return blades;
  }

  #effect(kind, x, y, x2, y2, radius, duration, rgb = "255,255,255") {
    this.effects.push({ kind, x, y, x2, y2, radius, age: 0, duration, rgb, seed: seedFrom(x, y, this.effects.length, performance.now() % 997) });
    if (this.effects.length > MAX_EFFECTS) this.effects.shift();
  }

  #age(deltaTime) {
    for (const effect of this.effects) effect.age += deltaTime;
    this.effects = this.effects.filter((effect) => effect.age < effect.duration);
  }

  // ---------- Desenho ----------

  render(ctx, player) {
    if (!player) return;
    this.gadgets.render(ctx, player, this.gadgetRanks);
    const stats = this.stats;
    const time = performance.now() / 1000;
    ctx.save();
    // Chamas no chão primeiro (ficam por baixo do resto).
    for (const effect of this.effects) {
      if (effect.kind !== "flames") continue;
      const t = effect.age / effect.duration;
      additive(ctx, () => {
        glow(ctx, effect.x, effect.y, effect.radius, "255,110,40", 0.35 * (1 - t * 0.6));
        for (let i = 0; i < 7; i += 1) {
          const a = (effect.seed % 7) + i * 0.9;
          const flick = (time * 3 + i * 0.37) % 1;
          const fx = effect.x + Math.cos(a) * effect.radius * 0.55 * ((i % 3) / 2);
          const fy = effect.y + Math.sin(a) * effect.radius * 0.35 * ((i % 3) / 2) - flick * 14;
          glow(ctx, fx, fy, 10, "255,170,70", 0.7 * (1 - flick) * (1 - t * 0.5));
        }
      });
    }
    if (stats.orbitals > 0 && player.health > 0) {
      const blood = stats.bladeHeal > 0;
      additive(ctx, () => {
        for (const blade of this.#blades(player, stats.orbitals)) {
          for (let k = 1; k <= 4; k += 1) {
            const a = blade.angle - k * 0.09;
            glow(ctx, player.x + Math.cos(a) * ORBIT_RADIUS, player.y - 8 + Math.sin(a) * ORBIT_RADIUS * 0.62, 7 - k, blood ? "255,90,110" : "205,160,255", 0.35 - k * 0.07);
          }
          glow(ctx, blade.x, blade.y, 22, blood ? "255,70,90" : "170,110,255", 0.65);
          ctx.save();
          ctx.translate(blade.x, blade.y);
          ctx.rotate(blade.angle + Math.PI / 2);
          ctx.fillStyle = blood ? rgba("255,120,140", 0.9) : rgba("190,140,255", 0.9);
          ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(5, 0); ctx.lineTo(0, 13); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
          ctx.fillStyle = rgba("255,255,255", 0.95);
          ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(2, 0); ctx.lineTo(0, 8); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      });
    }
    // Campo Radiante: anel de calor pulsando em volta do operador.
    if (stats.aura > 0 && player.health > 0) {
      const radius = AURA_RADIUS * stats.fireRadius;
      const pulse = 0.5 + 0.5 * Math.sin(time * 5);
      additive(ctx, () => {
        glow(ctx, player.x, player.y, radius, "255,120,50", 0.1 + 0.04 * stats.aura + 0.05 * pulse);
        ctx.setLineDash([10, 8]);
        ctx.lineDashOffset = -time * 30;
        ctx.strokeStyle = rgba("255,160,80", 0.35 + 0.15 * pulse);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(player.x, player.y + 4, radius, radius * 0.62, 0, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        for (let i = 0; i < 3 + stats.aura * 2; i += 1) {
          const angle = time * 0.8 + (i / (3 + stats.aura * 2)) * TAU;
          const rise = (time * 0.9 + i * 0.37) % 1;
          glow(ctx, player.x + Math.cos(angle) * radius * 0.85, player.y + Math.sin(angle) * radius * 0.53 - rise * 16, 6, "255,190,110", 0.6 * (1 - rise));
        }
      });
    }
    for (const pet of this.pets) pet.render(ctx, time);
    for (const effect of this.effects) {
      const t = Math.min(1, effect.age / effect.duration);
      if (effect.kind === "zap") {
        additive(ctx, () => {
          bolt(ctx, effect.x, effect.y, effect.x2, effect.y2, effect.seed, effect.rgb, 1 - t, 2.6, 14);
          glow(ctx, effect.x2, effect.y2, 26, effect.rgb, 0.7 * (1 - t));
        });
      } else if (effect.kind === "boom") {
        additive(ctx, () => {
          glow(ctx, effect.x, effect.y, effect.radius * (0.5 + 0.4 * easeOut(t)), effect.rgb, 0.5 * (1 - t));
          ring(ctx, effect.x, effect.y, effect.radius * easeOut(t), 3, "255,170,80", 1 - t);
          sparks(ctx, effect.x, effect.y, effect.seed, 10, t, effect.radius, "255,200,120", 2);
        });
      } else if (effect.kind === "wave" || effect.kind === "frostwave") {
        additive(ctx, () => {
          ring(ctx, effect.x, effect.y, effect.radius * easeOut(t), effect.kind === "frostwave" ? 6 : 4, effect.rgb, 1 - t);
          glow(ctx, effect.x, effect.y, effect.radius * easeOut(t), effect.rgb, 0.25 * (1 - t));
          if (effect.kind === "frostwave") sparks(ctx, effect.x, effect.y, effect.seed, 18, t, effect.radius, "228,251,255", 2);
        });
      } else if (effect.kind === "meteor") {
        const impact = Math.max(0.1, (effect.duration - 0.5) / effect.duration);
        if (t < impact) {
          const p = t / impact;
          ctx.strokeStyle = rgba(effect.rgb, 0.5 + 0.4 * p);
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 5]);
          ctx.beginPath(); ctx.ellipse(effect.x, effect.y, effect.radius, effect.radius * 0.55, 0, 0, TAU); ctx.stroke();
          ctx.setLineDash([]);
          const mx = effect.x + (1 - p) * 220; const my = effect.y - (1 - p) * 420;
          additive(ctx, () => {
            ctx.strokeStyle = rgba("236,224,255", 0.5);
            ctx.lineWidth = 6;
            ctx.beginPath(); ctx.moveTo(mx + 60, my - 110); ctx.lineTo(mx, my); ctx.stroke();
            glow(ctx, mx, my, 26, effect.rgb, 0.9);
          });
        } else {
          const p = (t - impact) / (1 - impact);
          additive(ctx, () => {
            glow(ctx, effect.x, effect.y, effect.radius * 1.3, effect.rgb, 0.8 * (1 - p));
            ring(ctx, effect.x, effect.y, effect.radius * (0.4 + 0.8 * easeOut(p)), 4, effect.rgb, 1 - p);
            sparks(ctx, effect.x, effect.y, effect.seed, 16, p, effect.radius * 1.2, "236,224,255", 2.5);
          });
        }
      } else if (effect.kind === "shard") {
        // Estilhaço: traço que corre do ponto de origem para fora.
        const head = easeOut(Math.min(1, t * 2.2));
        const tail = Math.max(0, head - 0.35);
        const hx = effect.x + (effect.x2 - effect.x) * head; const hy = effect.y + (effect.y2 - effect.y) * head;
        const tx = effect.x + (effect.x2 - effect.x) * tail; const ty = effect.y + (effect.y2 - effect.y) * tail;
        additive(ctx, () => {
          ctx.lineCap = "round";
          ctx.strokeStyle = rgba(effect.rgb, 0.85 * (1 - t));
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke();
          glow(ctx, hx, hy, 8, effect.rgb, 0.8 * (1 - t));
        });
      } else if (effect.kind === "mark") {
        // Marca do gatilho: cantoneiras douradas fechando sobre o alvo.
        additive(ctx, () => brackets(ctx, effect.x, effect.y, effect.radius * (1.4 - 0.4 * easeOut(t)), t * 2, effect.rgb, 1 - t, 2.5));
      } else if (effect.kind === "nova") {
        // Supernova: clarão branco, anel grosso dourado e faíscas por toda a área.
        additive(ctx, () => {
          glow(ctx, effect.x, effect.y, effect.radius * (0.35 + 0.75 * easeOut(t)), "255,245,220", 0.85 * (1 - t));
          ring(ctx, effect.x, effect.y, effect.radius * easeOut(t), 8, effect.rgb, 1 - t);
          ring(ctx, effect.x, effect.y, effect.radius * 0.6 * easeOut(Math.min(1, t * 1.4)), 4, "255,240,200", 0.8 * (1 - t));
          sparks(ctx, effect.x, effect.y, effect.seed, 26, t, effect.radius, "255,220,150", 3);
        });
      } else if (effect.kind === "singularity") {
        // Buraco negro: núcleo escuro, anéis caindo para dentro e um disco girando.
        const life = effect.duration;
        const grow = Math.min(1, effect.age / 0.25);
        const fade = Math.min(1, (life - effect.age) / 0.35);
        const core = 18 + 10 * grow;
        ctx.fillStyle = `rgba(8, 2, 20, ${0.85 * fade})`;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, core, 0, TAU); ctx.fill();
        additive(ctx, () => {
          glow(ctx, effect.x, effect.y, effect.radius * 0.9 * grow, effect.rgb, 0.22 * fade);
          for (let i = 0; i < 3; i += 1) {
            const phase = (time * 1.4 + i / 3) % 1;
            ring(ctx, effect.x, effect.y, core + (effect.radius - core) * (1 - phase), 2, effect.rgb, 0.55 * phase * fade);
          }
          ctx.save();
          ctx.translate(effect.x, effect.y);
          ctx.rotate(time * 2.6);
          ctx.strokeStyle = rgba("220,190,255", 0.75 * fade);
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(0, 0, core * 1.9, core * 0.7, 0, 0, TAU); ctx.stroke();
          ctx.restore();
        });
        ctx.strokeStyle = rgba("255,255,255", 0.6 * fade);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, core, 0, TAU); ctx.stroke();
      } else if (effect.kind === "slash") {
        additive(ctx, () => glow(ctx, effect.x, effect.y, effect.radius * (1 + t), effect.rgb, 0.7 * (1 - t)));
      } else if (effect.kind !== "flames") {
        renderPetEffect(ctx, effect, t);
      }
    }
    ctx.restore();
  }

  // ---------- Rede e partida salva ----------

  get netState() {
    return {
      p: [...this.picks],
      a: Math.round(this.#orbitAngle * 100) / 100,
      e: this.effects.map((effect) => [effect.kind, Math.round(effect.x), Math.round(effect.y), Math.round(effect.x2 * 100) / 100, Math.round(effect.y2 * 100) / 100, Math.round(effect.radius), Math.round(effect.age * 100) / 100, effect.duration, effect.seed, effect.rgb]),
      pt: this.pets.map((pet) => pet.netState),
      gd: this.gadgets.netState,
      nv: this.novaCount,
      w: this.weaponId,
      bf: [...this.#buffs].map(([id, remaining]) => [id, Math.round(remaining * 10) / 10]),
      bc: this.buffsCollected,
    };
  }

  applyNetState(state) {
    if (!state) return;
    if (Array.isArray(state.p)) {
      this.picks = new Map(state.p.filter(([id, rank]) => findAugment(id) && Number.isFinite(rank)));
      this.#invalidate();
    }
    if (Number.isFinite(state.a)) this.#orbitAngle = state.a;
    if (Number.isFinite(state.nv)) this.novaCount = state.nv;
    if (state.gd) this.gadgets.applyNetState(state.gd);
    if (typeof state.w === "string" && WEAPONS[state.w]) this.weaponId = state.w;
    if (Array.isArray(state.bf)) this.#buffs = new Map(state.bf.filter(([id, remaining]) => potionById(id) && remaining > 0));
    if (Number.isFinite(state.bc) && state.bc !== this.buffsCollected) {
      this.buffsCollected = state.bc;
      // A poção mais nova é a que tem mais tempo sobrando.
      this.lastBuff = [...this.#buffs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? this.lastBuff;
    }
    if (Array.isArray(state.e)) {
      this.effects = state.e.map(([kind, x, y, x2, y2, radius, age, duration, seed, rgb]) => ({
        kind: typeof kind === "string" ? kind : "boom", x, y, x2, y2, radius, age: Number(age) || 0, duration: Number(duration) || 0.3, seed, rgb: typeof rgb === "string" ? rgb : "255,255,255",
      }));
    }
    if (Array.isArray(state.pt)) {
      this.pets = state.pt.map((data) => {
        const existing = this.pets.find((pet) => pet.slot === data[1] && pet.type === PET_KINDS[data[0]]);
        if (existing) { existing.applyNet(data); return existing; }
        return Pet.fromNet(data);
      });
    }
  }

  advanceNet(deltaTime) {
    this.#age(deltaTime);
    this.#ageBuffs(deltaTime);
    this.#orbitAngle = (this.#orbitAngle + ORBIT_SPEED * deltaTime) % TAU;
    for (const pet of this.pets) pet.advanceNet(deltaTime);
    this.gadgets.advanceNet(deltaTime);
  }

  // Oferta para o convidado escolher (vai junto do snapshot).
  // Conta o tempo da escolha. Devolve true quando escolheu sozinho (tempo esgotado).
  tickOffer(deltaTime, player) {
    if (!this.offer) return false;
    this.offerTime = Math.max(0, this.offerTime - Math.max(0, deltaTime));
    if (this.offerTime > 0) return false;
    this.choose(Math.floor(Math.random() * this.offer.length), player);
    return true;
  }

  get offerWire() {
    return this.offer ? { o: this.offer, r: this.rerolls, l: this.offerLevel, b: this.offerBonus === "weapon" ? 3 : 0, t: Math.ceil(this.offerTime * 10) / 10 } : null;
  }

  serialize(player) {
    return { p: [...this.picks], r: this.rerolls, d: this.pending, lives: player?.extraLives ?? 0, g: this.#grownHealth, w: this.weaponId, wp: this.#weaponPicks + (this.offer && this.offerBonus === "weapon" ? 1 : 0) };
  }

  restore(data, player) {
    if (!data) return;
    this.picks = new Map((Array.isArray(data.p) ? data.p : []).filter(([id, rank]) => findAugment(id) && Number.isFinite(rank)));
    this.rerolls = Number.isFinite(data.r) ? Math.max(0, Math.min(MAX_REROLLS, data.r)) : START_REROLLS;
    this.pending = Number.isFinite(data.d) ? Math.max(0, data.d) : 0;
    this.#grownHealth = Number.isFinite(data.g) ? Math.max(0, Math.min(GROWTH_CAP, data.g)) : 0;
    this.weaponId = typeof data.w === "string" && WEAPONS[data.w] ? data.w : defaultWeaponFor(this.operatorId);
    this.#weaponPicks = Number.isFinite(data.wp) ? Math.max(0, Math.min(this.pending, data.wp)) : 0;
    this.#invalidate();
    this.#syncPets();
    if (player) {
      this.apply(player, null);
      player.extraLives = Number.isFinite(data.lives) ? Math.max(0, data.lives) : 0;
    }
  }
}
