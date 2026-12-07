import React from 'react';
import {
  MusicNotes, Timer, Scales, MapTrifold, Hourglass, Target, Link, Rocket, Heart,
  Repeat, Sparkle, Gear, Pencil, PlusCircle, ClipboardText, NotePencil,
  Folder, Tag, CalendarBlank, Lightbulb, Trophy, ChatCircle, Moon, Sun,
  Briefcase, User, BookOpen, Barbell, House, Wallet, CheckCircle, XCircle, Circle, X,
  Code, Factory, Headset, SlidersHorizontal, EnvelopeSimple, ShoppingCart, Car, Coffee,
  GraduationCap, Globe, Camera, Palette, PawPrint, Plant, Airplane, Wrench
} from '@phosphor-icons/react';
import './styles.css';

export const ICON_OPTIONS = [
  ['tag', 'Etiqueta'], ['briefcase', 'Trabalho'], ['user', 'Pessoal'],
  ['book', 'Estudos'], ['barbell', 'Saúde'], ['house', 'Casa'],
  ['wallet', 'Finanças'], ['heart', 'Bem-estar'], ['target', 'Objetivo'],
  ['music', 'Música'], ['note', 'Anotações'], ['calendar', 'Agenda'], ['folder', 'Pasta'],
  ['code', 'Desenvolvimento'], ['factory', 'Produção'], ['headset', 'Assistência'],
  ['sliders', 'Controle'], ['envelope', 'Email'], ['cart', 'Compras'], ['car', 'Transporte'],
  ['coffee', 'Café'], ['graduation', 'Formação'], ['globe', 'Internet'], ['camera', 'Fotografia'],
  ['palette', 'Arte'], ['paw', 'Animais'], ['plant', 'Natureza'], ['airplane', 'Viagem'],
  ['wrench', 'Manutenção'], ['rocket', 'Projetos'], ['clipboard', 'Lista'], ['lightbulb', 'Ideias'],
  ['trophy', 'Conquistas'], ['timer', 'Cronômetro'], ['chat', 'Conversas']
];

const icons = {
  music: [MusicNotes, '#a78bfa'],
  timer: [Timer, '#ef4444'], scales: [Scales, '#a78bfa'], map: [MapTrifold, '#34d399'],
  hourglass: [Hourglass, '#fbbf24'], target: [Target, '#f87171'], link: [Link, '#38bdf8'],
  rocket: [Rocket, '#fb923c'], heart: [Heart, '#f472b6'], repeat: [Repeat, '#2dd4bf'],
  sparkle: [Sparkle, '#fbbf24'], gear: [Gear, '#a78bfa'], pencil: [Pencil, '#38bdf8'],
  plus: [PlusCircle, '#34d399'], clipboard: [ClipboardText, '#fbbf24'], note: [NotePencil, '#38bdf8'],
  folder: [Folder, '#fbbf24'], tag: [Tag, '#a78bfa'], calendar: [CalendarBlank, '#38bdf8'],
  lightbulb: [Lightbulb, '#fbbf24'], trophy: [Trophy, '#fbbf24'], chat: [ChatCircle, '#2dd4bf'],
  moon: [Moon, '#a78bfa'], sun: [Sun, '#fbbf24'], briefcase: [Briefcase, '#60a5fa'],
  user: [User, '#34d399'], book: [BookOpen, '#a78bfa'], barbell: [Barbell, '#fb923c'],
  house: [House, '#f472b6'], wallet: [Wallet, '#34d399'],
  code: [Code, '#f87171'], factory: [Factory, '#60a5fa'], headset: [Headset, '#fb923c'],
  sliders: [SlidersHorizontal, '#f472b6'], envelope: [EnvelopeSimple, '#34d399'],
  cart: [ShoppingCart, '#60a5fa'], car: [Car, '#60a5fa'], coffee: [Coffee, '#c08457'],
  graduation: [GraduationCap, '#a78bfa'], globe: [Globe, '#38bdf8'], camera: [Camera, '#f472b6'],
  palette: [Palette, '#a78bfa'], paw: [PawPrint, '#fb923c'], plant: [Plant, '#34d399'],
  airplane: [Airplane, '#38bdf8'], wrench: [Wrench, '#94a3b8'],
  check: [CheckCircle, '#34d399'], failed: [XCircle, '#f87171'], circle: [Circle, '#fbbf24'], close: [X, '#f87171']
};

export default function AppIcon({ name = 'tag', color, size = 20, label, className = '', ...props }) {
  const [Icon, defaultColor] = icons[name] || icons.tag;
  return <Icon {...props} size={size} color={color || defaultColor} weight="duotone"
    className={`app-icon ${className}`.trim()} aria-hidden={label ? undefined : true}
    role={label ? 'img' : undefined} aria-label={label} />;
}
