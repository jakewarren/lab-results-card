import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDictionary } from '../site/lib/dictionary.js';
import { normalizeUnit } from '../site/lib/values.js';

const load = () => JSON.parse(readFileSync(new URL('../site/data/dictionary.json', import.meta.url), 'utf8'));
// Only a line without a unit takes the default code: a printed unit must have a code of its own.
const codeFor = (entry, unit) => entry.codes[unit] ?? (unit === '' ? entry.codes[Object.keys(entry.codes)[0]] : undefined);

/** Names as Quest prints them: [name, heading, unit, LOINC]. Each group is added by its own task. */
const QUEST_TESTS = {
  'Medication levels': [
    ['LITHIUM', '', 'mmol/L', '14334-7'],
    ['LITHIUM, SERUM', '', 'mmol/L', '14334-7'],
    ['DIGOXIN', '', 'ng/mL', '10535-3'],
    ['DIGOXIN LEVEL', '', 'ng/mL', '10535-3'],
    ['DIGOXIN', '', 'mcg/L', '10535-3'],
    ['VALPROIC ACID', '', 'mcg/mL', '4086-5'],
    ['VALPROIC ACID, TOTAL', '', 'mcg/mL', '4086-5'],
    ['VALPROIC ACID', '', 'mg/L', '4086-5'],
    ['VALPROIC ACID, FREE', '', 'mcg/mL', '4087-3'],
    ['VALPROIC ACID, FREE', '', 'mg/L', '4087-3'],
    ['CARBAMAZEPINE, TOTAL', '', 'mcg/mL', '3432-2'],
    ['CARBAMAZEPINE', '', 'mcg/mL', '3432-2'],
    ['CARBAMAZEPINE, TOTAL', '', 'mg/L', '3432-2'],
    ['PHENYTOIN', '', 'mcg/mL', '3968-5'],
    ['PHENYTOIN, TOTAL', '', 'mcg/mL', '3968-5'],
    ['PHENYTOIN', '', 'mg/L', '3968-5'],
    ['PHENYTOIN, FREE', '', 'mcg/mL', '3969-3'],
    ['PHENYTOIN, FREE', '', 'mg/L', '3969-3'],
    ['PHENOBARBITAL', '', 'mcg/mL', '3948-7'],
    ['PHENOBARBITAL', '', 'mg/L', '3948-7'],
    ['LAMOTRIGINE', '', 'mcg/mL', '6948-4'],
    ['LAMOTRIGINE', '', 'mg/L', '6948-4'],
    ['LEVETIRACETAM', '', 'mcg/mL', '30471-7'],
    ['LEVETIRACETAM', '', 'mg/L', '30471-7'],
    ['TOPIRAMATE', '', 'mcg/mL', '17713-9'],
    ['TOPIRAMATE', '', 'mg/L', '17713-9'],
    ['ZONISAMIDE', '', 'mcg/mL', '29620-2'],
    ['ZONISAMIDE', '', 'mg/L', '29620-2'],
    ['LACOSAMIDE', '', 'mcg/mL', '59297-2'],
    ['LACOSAMIDE', '', 'mg/L', '59297-2'],
    ['GABAPENTIN', '', 'mcg/mL', '9738-6'],
    ['GABAPENTIN', '', 'mg/L', '9738-6'],
    ['PREGABALIN', '', 'mcg/mL', '47414-8'],
    ['PREGABALIN', '', 'mg/L', '47414-8'],
    ['FELBAMATE', '', 'mcg/mL', '6899-9'],
    ['FELBAMATE', '', 'mg/L', '6899-9'],
    ['ETHOSUXIMIDE', '', 'mcg/mL', '3616-0'],
    ['ETHOSUXIMIDE', '', 'mg/L', '3616-0'],
    ['CLONAZEPAM', '', 'ng/mL', '3494-2'],
    ['CLONAZEPAM', '', 'mcg/L', '3494-2'],
    ['VANCOMYCIN', '', 'mcg/mL', '20578-1'],
    ['VANCOMYCIN, RANDOM', '', 'mcg/mL', '20578-1'],
    ['VANCOMYCIN', '', 'mg/L', '20578-1'],
    ['VANCOMYCIN, PEAK', '', 'mcg/mL', '4090-7'],
    ['VANCOMYCIN, PEAK', '', 'mg/L', '4090-7'],
    ['VANCOMYCIN, TROUGH', '', 'mcg/mL', '4092-3'],
    ['VANCOMYCIN, TROUGH', '', 'mg/L', '4092-3'],
    ['GENTAMICIN', '', 'mcg/mL', '35668-3'],
    ['GENTAMICIN, RANDOM', '', 'mcg/mL', '35668-3'],
    ['GENTAMICIN', '', 'mg/L', '35668-3'],
    ['TOBRAMYCIN', '', 'mcg/mL', '35670-9'],
    ['TOBRAMYCIN, RANDOM', '', 'mcg/mL', '35670-9'],
    ['TOBRAMYCIN', '', 'mg/L', '35670-9'],
    ['AMIKACIN', '', 'mcg/mL', '35669-1'],
    ['AMIKACIN, RANDOM', '', 'mcg/mL', '35669-1'],
    ['AMIKACIN', '', 'mg/L', '35669-1'],
    ['THEOPHYLLINE', '', 'mcg/mL', '4049-3'],
    ['THEOPHYLLINE', '', 'mg/L', '4049-3'],
    ['CAFFEINE', '', 'mcg/mL', '3422-3'],
    ['CAFFEINE', '', 'mg/L', '3422-3'],
    ['CYCLOSPORINE A TROUGH, LC/MS/MS, BLOOD', '', 'ng/mL', '53828-0'],
    ['CYCLOSPORINE A TROUGH, LC/MS/MS', '', 'ng/mL', '53828-0'],
    ['CYCLOSPORINE A TROUGH', '', 'ng/mL', '53828-0'],
    ['CYCLOSPORINE A TROUGH, LC/MS/MS, BLOOD', '', 'mcg/L', '53828-0'],
    ['TACROLIMUS, HIGHLY SENSITIVE, LC/MS/MS', '', 'ng/mL', '11253-2'],
    ['TACROLIMUS, HIGHLY SENSITIVE', '', 'ng/mL', '11253-2'],
    ['TACROLIMUS, HIGHLY SENSITIVE, LC/MS/MS', '', 'mcg/L', '11253-2'],
    ['SIROLIMUS, LC/MS/MS', '', 'ng/mL', '29247-4'],
    ['SIROLIMUS', '', 'ng/mL', '29247-4'],
    ['SIROLIMUS, LC/MS/MS', '', 'mcg/L', '29247-4'],
    ['EVEROLIMUS, BLOOD', '', 'ng/mL', '50544-6'],
    ['EVEROLIMUS', '', 'ng/mL', '50544-6'],
    ['EVEROLIMUS, BLOOD', '', 'mcg/L', '50544-6'],
    ['METHOTREXATE', '', 'umol/L', '14836-1'],
    ['ACETAMINOPHEN', '', 'mcg/mL', '3298-7'],
    ['ACETAMINOPHEN', '', 'mg/L', '3298-7'],
    ['SALICYLATE', '', 'mg/dL', '4024-6'],
    ['ALCOHOL, ETHYL', '', 'mg/dL', '5640-8'],
    ['ETHYL ALCOHOL, BLOOD', '', 'mg/dL', '5640-8'],
    ['ALCOHOL, ETHYL', '', 'g/dL(%)', '5640-8'],
    ['NORTRIPTYLINE', '', 'ng/mL', '3872-9'],
    ['NORTRIPTYLINE', '', 'mcg/L', '3872-9'],
    ['DESIPRAMINE', '', 'ng/mL', '3531-1'],
    ['DESIPRAMINE', '', 'mcg/L', '3531-1'],
    ['OLANZAPINE', '', 'ng/mL', '12389-3'],
    ['OLANZAPINE', '', 'mcg/L', '12389-3'],
    ['QUETIAPINE, SERUM/PLASMA', '', 'ng/mL', '26776-5'],
    ['QUETIAPINE', '', 'ng/mL', '26776-5'],
    ['QUETIAPINE, SERUM/PLASMA', '', 'mcg/L', '26776-5'],
    ['ARIPIPRAZOLE, QUANTITATIVE, SERUM/PLASMA', '', 'ng/mL', '38893-4'],
    ['ARIPIPRAZOLE', '', 'ng/mL', '38893-4'],
    ['ARIPIPRAZOLE, QUANTITATIVE, SERUM/PLASMA', '', 'mcg/L', '38893-4'],
    ['HALOPERIDOL', '', 'ng/mL', '3669-9'],
    ['HALOPERIDOL', '', 'mcg/L', '3669-9'],
    ['ESCITALOPRAM, SERUM/PLASMA', '', 'ng/mL', '34405-1'],
    ['ESCITALOPRAM', '', 'ng/mL', '34405-1'],
    ['ESCITALOPRAM, SERUM/PLASMA', '', 'mcg/L', '34405-1'],
    ['CITALOPRAM, SERUM/PLASMA', '', 'ng/mL', '34635-3'],
    ['CITALOPRAM', '', 'ng/mL', '34635-3'],
    ['CITALOPRAM, SERUM/PLASMA', '', 'mcg/L', '34635-3'],
    ['SERTRALINE', '', 'ng/mL', '6906-2'],
    ['SERTRALINE', '', 'mcg/L', '6906-2'],
    ['DESMETHYLSERTRALINE', '', 'ng/mL', '6897-3'],
    ['DESMETHYLSERTRALINE', '', 'mcg/L', '6897-3'],
    ['DULOXETINE, SERUM/PLASMA', '', 'ng/mL', '46227-5'],
    ['DULOXETINE', '', 'ng/mL', '46227-5'],
    ['DULOXETINE, SERUM/PLASMA', '', 'mcg/L', '46227-5'],
    ['HYDROXYCHLOROQUINE, BLOOD', '', 'ng/mL', '95921-3'],
    ['HYDROXYCHLOROQUINE', '', 'ng/mL', '95921-3'],
    ['HYDROXYCHLOROQUINE, BLOOD', '', 'mcg/L', '95921-3'],
    ['FLECAINIDE', '', 'mcg/mL', '3638-4'],
    ['FLECAINIDE', '', 'mg/L', '3638-4'],
    ['NICOTINE', '', 'ng/mL', '3853-9'],
    ['NICOTINE', '', 'mcg/L', '3853-9'],
    ['COTININE', '', 'ng/mL', '10365-5'],
    ['COTININE', '', 'mcg/L', '10365-5'],
    ['INFLIXIMAB LEVEL', '', 'mcg/mL', '86896-8'],
    ['INFLIXIMAB', '', 'mcg/mL', '86896-8'],
    ['INFLIXIMAB LEVEL', '', 'mg/L', '86896-8'],
    ['ADALIMUMAB LEVEL', '', 'mcg/mL', '86894-3'],
    ['ADALIMUMAB', '', 'mcg/mL', '86894-3'],
    ['ADALIMUMAB LEVEL', '', 'mg/L', '86894-3'],
  ],
  'Allergens': [
    ['BARLEY (F6) IGE', 'IGE', 'kU/L', '6037-6'],
    ['OAT (F7) IGE', 'IGE', 'kU/L', '6190-3'],
    ['MAIZE/CORN (F8) IGE', 'IGE', 'kU/L', '6087-1'],
    ['CORN IGE', 'IGE', 'kU/L', '6087-1'],
    ['RICE (F9) IGE', 'IGE', 'kU/L', '6230-7'],
    ['RICE', 'IGE', 'kU/L', '6230-7'],
    ['RYE (F5) IGE', 'IGE', 'kU/L', '7674-5'],
    ['BUCKWHEAT (F11) IGE', 'IGE', 'kU/L', '6054-1'],
    ['BUCKWHEAT', 'IGE', 'kU/L', '6054-1'],
    ['PEA (F12) IGE', 'IGE', 'kU/L', '6204-2'],
    ['PEA', 'IGE', 'kU/L', '6204-2'],
    ['ORANGE (F33) IGE', 'IGE', 'kU/L', '6194-5'],
    ['POTATO (F35) IGE', 'IGE', 'kU/L', '6220-8'],
    ['POTATO', 'IGE', 'kU/L', '6220-8'],
    ['COCONUT (F36) IGE', 'IGE', 'kU/L', '6081-4'],
    ['COCONUT', 'IGE', 'kU/L', '6081-4'],
    ['TOMATO (F25) IGE', 'IGE', 'kU/L', '6266-1'],
    ['TOMATO', 'IGE', 'kU/L', '6266-1'],
    ['PORK (F26) IGE', 'IGE', 'kU/L', '6219-0'],
    ['PORK', 'IGE', 'kU/L', '6219-0'],
    ['BEEF (F27) IGE', 'IGE', 'kU/L', '6039-2'],
    ['BEEF', 'IGE', 'kU/L', '6039-2'],
    ['CARROT (F31) IGE', 'IGE', 'kU/L', '6061-6'],
    ['CARROT', 'IGE', 'kU/L', '6061-6'],
    ['STRAWBERRY (F44) IGE', 'IGE', 'kU/L', '6257-0'],
    ['STRAWBERRY', 'IGE', 'kU/L', '6257-0'],
    ['YEAST (F45) IGE', 'IGE', 'kU/L', '6287-7'],
    ['BAKER\'S YEAST', 'IGE', 'kU/L', '6287-7'],
    ['YEAST', 'IGE', 'kU/L', '6287-7'],
    ['GARLIC (F47) IGE', 'IGE', 'kU/L', '6122-6'],
    ['GARLIC', 'IGE', 'kU/L', '6122-6'],
    ['ONION (F48) IGE', 'IGE', 'kU/L', '6193-7'],
    ['ONION', 'IGE', 'kU/L', '6193-7'],
    ['APPLE (F49) IGE', 'IGE', 'kU/L', '6021-0'],
    ['APPLE', 'IGE', 'kU/L', '6021-0'],
    ['CHICKEN MEAT (F83) IGE', 'IGE', 'kU/L', '6071-5'],
    ['CHICKEN MEAT', 'IGE', 'kU/L', '6071-5'],
    ['CELERY (F85) IGE', 'IGE', 'kU/L', '6065-7'],
    ['CELERY', 'IGE', 'kU/L', '6065-7'],
    ['BANANA (F92) IGE', 'IGE', 'kU/L', '6035-0'],
    ['BANANA', 'IGE', 'kU/L', '6035-0'],
    ['KIWI FRUIT (F84) IGE', 'IGE', 'kU/L', '6154-9'],
    ['KIWI FRUIT', 'IGE', 'kU/L', '6154-9'],
    ['KIWI', 'IGE', 'kU/L', '6154-9'],
    ['AVOCADO (F96) IGE', 'IGE', 'kU/L', '6033-5'],
    ['AVOCADO', 'IGE', 'kU/L', '6033-5'],
    ['PEACH (F95) IGE', 'IGE', 'kU/L', '6205-9'],
    ['PEACH', 'IGE', 'kU/L', '6205-9'],
    ['PISTACHIO (F203) IGE', 'IGE', 'kU/L', '7613-3'],
    ['PISTACHIO', 'IGE', 'kU/L', '7613-3'],
    ['PECAN NUT (F201) IGE', 'IGE', 'kU/L', '6208-3'],
    ['PECAN NUT', 'IGE', 'kU/L', '6208-3'],
    ['MUSHROOM (F212) IGE', 'IGE', 'kU/L', '6848-6'],
    ['MUSHROOM', 'IGE', 'kU/L', '6848-6'],
    ['TURKEY MEAT (F284) IGE', 'IGE', 'kU/L', '6271-1'],
    ['TURKEY MEAT', 'IGE', 'kU/L', '6271-1'],
    ['EGG YOLK (F75) IGE', 'IGE', 'kU/L', '6107-7'],
    ['EGG YOLK', 'IGE', 'kU/L', '6107-7'],
    ['CASEIN (F78) IGE', 'IGE', 'kU/L', '6062-4'],
    ['CASEIN', 'IGE', 'kU/L', '6062-4'],
    ['GLUTEN (F79) IGE', 'IGE', 'kU/L', '6125-9'],
    ['GLUTEN', 'IGE', 'kU/L', '6125-9'],
    ['MUSTARD (F89) IGE', 'IGE', 'kU/L', '6185-3'],
    ['MUSTARD', 'IGE', 'kU/L', '6185-3'],
    ['OYSTER (F290) IGE', 'IGE', 'kU/L', '7558-0'],
    ['OYSTER', 'IGE', 'kU/L', '7558-0'],
    ['GALACTOSE-ALPHA-1,3-GALACTOSE (ALPHA-GAL) IGE', 'IGE', 'kU/L', '73837-7'],
    ['ALPHA-GAL', 'IGE', 'kU/L', '73837-7'],
    ['GALACTOSE-ALPHA-1,3-GALACTOSE', 'IGE', 'kU/L', '73837-7'],
    ['HORSE DANDER (E3) IGE', 'IGE', 'kU/L', '6143-2'],
    ['HORSE DANDER', 'IGE', 'kU/L', '6143-2'],
    ['LATEX (K82) IGE', 'IGE', 'kU/L', '6158-0'],
    ['LATEX', 'IGE', 'kU/L', '6158-0'],
    ['PENICILLOYL G (C1) IGE', 'IGE', 'kU/L', '6851-0'],
    ['PENICILLOYL G', 'IGE', 'kU/L', '6851-0'],
    ['PENICILLIN G', 'IGE', 'kU/L', '6851-0'],
    ['GIANT RAGWEED (TALL) (W3) IGE', 'IGE', 'kU/L', '6124-2'],
    ['GIANT RAGWEED (TALL)', 'IGE', 'kU/L', '6124-2'],
    ['GIANT RAGWEED', 'IGE', 'kU/L', '6124-2'],
    ['WESTERN RAGWEED (W2) IGE', 'IGE', 'kU/L', '6275-2'],
    ['WESTERN RAGWEED', 'IGE', 'kU/L', '6275-2'],
    ['SWEET GUM (T211) IGE', 'IGE', 'kU/L', '6260-4'],
    ['SWEET GUM', 'IGE', 'kU/L', '6260-4'],
    ['PRIVET (T210) IGE', 'IGE', 'kU/L', '7632-3'],
    ['PRIVET', 'IGE', 'kU/L', '7632-3'],
    ['HACKBERRY (RT44) IGE', 'IGE', 'kU/L', '7383-3'],
    ['HACKBERRY', 'IGE', 'kU/L', '7383-3'],
    ['WILLOW (T12) IGE', 'IGE', 'kU/L', '6285-1'],
    ['WILLOW', 'IGE', 'kU/L', '6285-1'],
    ['MESQUITE TREE (T20) IGE', 'IGE', 'kU/L', '6173-9'],
    ['MESQUITE TREE', 'IGE', 'kU/L', '6173-9'],
    ['MESQUITE', 'IGE', 'kU/L', '6173-9'],
    ['RED CEDAR (T57) IGE', 'IGE', 'kU/L', '7195-1'],
    ['RED CEDAR', 'IGE', 'kU/L', '7195-1'],
    ['EASTERN RED CEDAR', 'IGE', 'kU/L', '7195-1'],
    ['CANDIDA ALBICANS (M5) IGE', 'IGE', 'kU/L', '6059-0'],
    ['CANDIDA ALBICANS', 'IGE', 'kU/L', '6059-0'],
    ['EPICOCCUM PURPURASCENS (M14) IGE', 'IGE', 'kU/L', '6111-9'],
    ['EPICOCCUM PURPURASCENS', 'IGE', 'kU/L', '6111-9'],
    ['FUSARIUM MONILIFORME (M9) IGE', 'IGE', 'kU/L', '6121-8'],
    ['FUSARIUM MONILIFORME', 'IGE', 'kU/L', '6121-8'],
    ['HELMINTHOSPORIUM HALODES (M8) IGE', 'IGE', 'kU/L', '6138-2'],
    ['HELMINTHOSPORIUM HALODES', 'IGE', 'kU/L', '6138-2'],
    ['CHICKEN FEATHERS (E85) IGE', 'IGE', 'kU/L', '6070-7'],
    ['CHICKEN FEATHERS', 'IGE', 'kU/L', '6070-7'],
    ['HONEY BEE (I1) IGE', 'IGE', 'kU/L', '6844-5'],
    ['HONEY BEE', 'IGE', 'kU/L', '6844-5'],
    ['YELLOW JACKET (I3) IGE', 'IGE', 'kU/L', '6740-5'],
    ['YELLOW JACKET', 'IGE', 'kU/L', '6740-5'],
    ['PAPER WASP (I4) IGE', 'IGE', 'kU/L', '6198-6'],
    ['PAPER WASP', 'IGE', 'kU/L', '6198-6'],
    ['WHITE-FACED HORNET (I2) IGE', 'IGE', 'kU/L', '6280-2'],
    ['WHITE-FACED HORNET', 'IGE', 'kU/L', '6280-2'],
    ['YELLOW HORNET (I5) IGE', 'IGE', 'kU/L', '6288-5'],
    ['YELLOW HORNET', 'IGE', 'kU/L', '6288-5'],
    ['FIRE ANT (I70) IGE', 'IGE', 'kU/L', '6117-6'],
    ['FIRE ANT', 'IGE', 'kU/L', '6117-6'],
    ['IMPORTED FIRE ANT', 'IGE', 'kU/L', '6117-6'],
    ['MOSQUITO (I71) IGE', 'IGE', 'kU/L', '6177-0'],
    ['MOSQUITO', 'IGE', 'kU/L', '6177-0'],
  ],
  'Infections and immunity': [
    ['MEASLES ANTIBODY (IGG), IMMUNE STATUS', '', 'AU/mL', '7962-4'],
    ['MEASLES ANTIBODY (IGG)', '', 'AU/mL', '7962-4'],
    ['MEASLES IGG', '', 'AU/mL', '7962-4'],
    ['MEASLES IGG ANTIBODY', '', 'AU/mL', '7962-4'],
    ['MUMPS VIRUS ANTIBODY (IGG), IMMUNE STATUS', '', 'AU/mL', '25418-5'],
    ['MUMPS VIRUS ANTIBODY (IGG)', '', 'AU/mL', '25418-5'],
    ['MUMPS IGG', '', 'AU/mL', '25418-5'],
    ['MUMPS VIRUS IGG', '', 'AU/mL', '25418-5'],
    ['MUMPS VIRUS ANTIBODY (IGG), IMMUNE STATUS', '', 'index', '25418-5'],
    ['RUBELLA ANTIBODY (IGG), IMMUNE STATUS', '', 'IU/mL', '8014-3'],
    ['RUBELLA ANTIBODY (IGG)', '', 'IU/mL', '8014-3'],
    ['RUBELLA IGG', '', 'IU/mL', '8014-3'],
    ['RUBELLA IGG ANTIBODY', '', 'IU/mL', '8014-3'],
    ['RUBELLA ANTIBODY (IGG), IMMUNE STATUS', '', 'index', '5334-8'],
    ['VARICELLA-ZOSTER VIRUS ANTIBODY (IGG)', '', 'index', '5403-1'],
    ['VARICELLA ZOSTER VIRUS IGG', '', 'index', '5403-1'],
    ['VARICELLA IGG ANTIBODY', '', 'index', '5403-1'],
    ['VZV IGG', '', 'index', '5403-1'],
    ['HEPATITIS B SURFACE ANTIBODY IMMUNITY, QUANTITATIVE', '', 'mIU/mL', '5193-8'],
    ['HEPATITIS B SURFACE ANTIBODY IMMUNITY', '', 'mIU/mL', '5193-8'],
    ['HEPATITIS B SURFACE ANTIBODY, QUANTITATIVE', '', 'mIU/mL', '5193-8'],
    ['HEPATITIS B CORE ANTIBODY (IGM)', '', '', '24113-3'],
    ['HEPATITIS B CORE ANTIBODY, IGM', '', '', '24113-3'],
    ['HEPATITIS B CORE IGM ANTIBODY', '', '', '24113-3'],
    ['HEPATITIS B CORE AB, IGM', '', '', '24113-3'],
    ['HEPATITIS BE ANTIGEN', '', '', '13954-3'],
    ['HEPATITIS B E ANTIGEN', '', '', '13954-3'],
    ['HBE ANTIGEN', '', '', '13954-3'],
    ['HBEAG', '', '', '13954-3'],
    ['HEPATITIS BE ANTIBODY', '', '', '13953-5'],
    ['HEPATITIS B E ANTIBODY', '', '', '13953-5'],
    ['HBE ANTIBODY', '', '', '13953-5'],
    ['HBEAB', '', '', '13953-5'],
    ['HEPATITIS B VIRUS DNA, QUANTITATIVE, REAL-TIME PCR', '', 'IU/mL', '42595-9'],
    ['HEPATITIS B VIRUS DNA, QUANTITATIVE', '', 'IU/mL', '42595-9'],
    ['HBV DNA, QUANTITATIVE', '', 'IU/mL', '42595-9'],
    ['HEPATITIS B VIRUS DNA, QUANTITATIVE, REAL-TIME PCR', '', 'log IU/mL', '48398-2'],
    ['HEPATITIS C VIRAL RNA, QUANTITATIVE, REAL-TIME PCR', '', 'IU/mL', '11011-4'],
    ['HEPATITIS C VIRUS RNA, QUANTITATIVE', '', 'IU/mL', '11011-4'],
    ['HCV RNA, QUANTITATIVE', '', 'IU/mL', '11011-4'],
    ['HCV RNA, QUANTITATIVE REAL TIME PCR', '', 'IU/mL', '11011-4'],
    ['HCV RNA, QUANTITATIVE REAL TIME PCR', '', 'Log IU/mL', '38180-6'],
    ['HEPATITIS C VIRAL RNA, QUANTITATIVE, REAL-TIME PCR', '', 'log IU/mL', '38180-6'],
    ['HIV-1 RNA, QUANTITATIVE, REAL-TIME PCR', '', 'copies/mL', '20447-9'],
    ['HIV-1 RNA, QUANTITATIVE', '', 'copies/mL', '20447-9'],
    ['HIV-1 RNA, QUANTITATIVE, REAL-TIME PCR', '', 'log copies/mL', '29541-0'],
    ['TREPONEMA PALLIDUM ANTIBODY, IMMUNOASSAY', '', '', '24110-9'],
    ['T. PALLIDUM ANTIBODY, IMMUNOASSAY', '', '', '24110-9'],
    ['TREPONEMA PALLIDUM AB, IMMUNOASSAY', '', '', '24110-9'],
    ['TREPONEMA PALLIDUM ANTIBODY, PARTICLE AGGLUTINATION', '', '', '24312-1'],
    ['TREPONEMA PALLIDUM AB BY TP-PA', '', '', '24312-1'],
    ['T. PALLIDUM ANTIBODY, TP-PA', '', '', '24312-1'],
    ['TP-PA', '', '', '24312-1'],
    ['PARVOVIRUS B19 ANTIBODY (IGG)', '', 'index', '5273-8'],
    ['PARVOVIRUS B19 IGG', '', 'index', '5273-8'],
    ['PARVOVIRUS B19 IGG ANTIBODY', '', 'index', '5273-8'],
    ['PARVOVIRUS B19 ANTIBODY, IGG', '', 'index', '5273-8'],
    ['PARVOVIRUS B19 ANTIBODY (IGM)', '', 'index', '5274-6'],
    ['PARVOVIRUS B19 IGM', '', 'index', '5274-6'],
    ['PARVOVIRUS B19 IGM ANTIBODY', '', 'index', '5274-6'],
    ['PARVOVIRUS B19 ANTIBODY, IGM', '', 'index', '5274-6'],
    ['TOXOPLASMA ANTIBODY (IGG)', '', 'IU/mL', '8039-0'],
    ['TOXOPLASMA IGG', '', 'IU/mL', '8039-0'],
    ['TOXOPLASMA GONDII ANTIBODY, IGG', '', 'IU/mL', '8039-0'],
    ['TOXOPLASMA GONDII IGG', '', 'IU/mL', '8039-0'],
    ['TOXOPLASMA ANTIBODY (IGM)', '', 'AU/mL', '8040-8'],
    ['TOXOPLASMA IGM', '', 'AU/mL', '8040-8'],
    ['TOXOPLASMA GONDII ANTIBODY, IGM', '', 'AU/mL', '8040-8'],
    ['TOXOPLASMA GONDII IGM', '', 'AU/mL', '8040-8'],
    ['MYCOPLASMA PNEUMONIAE ANTIBODY (IGG)', '', 'U/mL', '5255-5'],
    ['MYCOPLASMA PNEUMONIAE IGG', '', 'U/mL', '5255-5'],
    ['M. PNEUMONIAE IGG', '', 'U/mL', '5255-5'],
    ['MYCOPLASMA PNEUMONIAE ANTIBODY, IGG', '', 'U/mL', '5255-5'],
    ['MYCOPLASMA PNEUMONIAE ANTIBODY (IGG)', '', 'index', '5255-5'],
    ['MYCOPLASMA PNEUMONIAE ANTIBODY (IGM)', '', 'U/mL', '5256-3'],
    ['MYCOPLASMA PNEUMONIAE IGM', '', 'U/mL', '5256-3'],
    ['M. PNEUMONIAE IGM', '', 'U/mL', '5256-3'],
    ['MYCOPLASMA PNEUMONIAE ANTIBODY, IGM', '', 'U/mL', '5256-3'],
    ['MYCOPLASMA PNEUMONIAE ANTIBODY (IGM)', '', 'index', '5256-3'],
    ['WEST NILE VIRUS ANTIBODY (IGG)', '', 'index', '38997-3'],
    ['WEST NILE VIRUS IGG ANTIBODY', '', 'index', '38997-3'],
    ['WEST NILE VIRUS IGG', '', 'index', '38997-3'],
    ['WEST NILE VIRUS ANTIBODY, IGG', '', 'index', '38997-3'],
    ['WEST NILE VIRUS ANTIBODY (IGM)', '', 'index', '38166-5'],
    ['WEST NILE VIRUS IGM ANTIBODY', '', 'index', '38166-5'],
    ['WEST NILE VIRUS IGM', '', 'index', '38166-5'],
    ['WEST NILE VIRUS ANTIBODY, IGM', '', 'index', '38166-5'],
    ['HELICOBACTER PYLORI, UREA BREATH TEST', '', '', '29891-9'],
    ['H. PYLORI, UREA BREATH TEST', '', '', '29891-9'],
    ['HELICOBACTER PYLORI BREATH TEST', '', '', '29891-9'],
    ['H. PYLORI BREATH TEST', '', '', '29891-9'],
    ['SARS-COV-2 RNA (COVID-19), QUALITATIVE NAAT', '', '', '94500-6'],
    ['SARS-COV-2 RNA, QUALITATIVE NAAT', '', '', '94500-6'],
    ['SARS-COV-2 RNA', '', '', '94500-6'],
    ['SARS-COV-2 TOTAL ANTIBODY, SPIKE, SEMI-QUANTITATIVE', '', 'U/mL', '94769-7'],
    ['SARS-COV-2 ANTIBODY, SPIKE, SEMI-QUANTITATIVE', '', 'U/mL', '94769-7'],
    ['SARS-COV-2 SPIKE TOTAL ANTIBODY', '', 'U/mL', '94769-7'],
    ['HETEROPHILE, MONO SCREEN', '', '', '5213-4'],
    ['HETEROPHILE ANTIBODY', '', '', '5213-4'],
    ['MONO SCREEN', '', '', '5213-4'],
    ['DNASE-B ANTIBODY', '', 'U/mL', '5133-4'],
    ['ANTI-DNASE B', '', 'U/mL', '5133-4'],
    ['DEOXYRIBONUCLEASE B ANTIBODY', '', 'U/mL', '5133-4'],
    ['CYTOMEGALOVIRUS DNA, QUANTITATIVE REAL-TIME PCR, PLASMA', '', 'IU/mL', '72493-0'],
    ['CYTOMEGALOVIRUS DNA, QUANTITATIVE REAL-TIME PCR', '', 'IU/mL', '72493-0'],
    ['CYTOMEGALOVIRUS DNA, QUANTITATIVE', '', 'IU/mL', '72493-0'],
    ['CMV DNA, QUANTITATIVE', '', 'IU/mL', '72493-0'],
    ['CYTOMEGALOVIRUS DNA, QUANTITATIVE REAL-TIME PCR, PLASMA', '', 'log IU/mL', '72494-8'],
    ['EPSTEIN-BARR VIRUS DNA, QUANTITATIVE, REAL-TIME PCR, PLASMA', '', 'IU/mL', '43730-1'],
    ['EPSTEIN-BARR VIRUS DNA, QUANTITATIVE, REAL-TIME PCR', '', 'IU/mL', '43730-1'],
    ['EPSTEIN-BARR VIRUS DNA, QUANTITATIVE', '', 'IU/mL', '43730-1'],
    ['EBV DNA, QUANTITATIVE', '', 'IU/mL', '43730-1'],
    ['EPSTEIN-BARR VIRUS DNA, QUANTITATIVE, REAL-TIME PCR, PLASMA', '', 'log IU/mL', '108213-0'],
    ['EPSTEIN-BARR VIRUS DNA, QUANTITATIVE, REAL-TIME PCR, PLASMA', '', 'copies/mL', '47982-4'],
    ['MYCOPLASMA GENITALIUM, RRNA, TMA', '', '', '100706-1'],
    ['MYCOPLASMA GENITALIUM RRNA', '', '', '100706-1'],
    ['MYCOPLASMA GENITALIUM, TMA', '', '', '100706-1'],
    ['HPV MRNA E6/E7', '', '', '69002-4'],
    ['HPV E6/E7 MRNA', '', '', '69002-4'],
    ['HUMAN PAPILLOMAVIRUS MRNA E6/E7', '', '', '69002-4'],
    ['TETANUS ANTITOXOID', '', 'IU/mL', '53935-3'],
    ['TETANUS TOXOID ANTIBODY', '', 'IU/mL', '53935-3'],
    ['TETANUS ANTIBODY', '', 'IU/mL', '53935-3'],
    ['DIPHTHERIA ANTITOXOID', '', 'IU/mL', '13227-4'],
    ['DIPHTHERIA TOXOID ANTIBODY', '', 'IU/mL', '13227-4'],
    ['DIPHTHERIA ANTIBODY', '', 'IU/mL', '13227-4'],
  ],
  'Autoimmunity': [
    ['DNA (DS) ANTIBODY', '', 'IU/mL', '5130-0'],
    ['DSDNA ANTIBODY', '', 'IU/mL', '5130-0'],
    ['DOUBLE STRANDED DNA ANTIBODY', '', 'IU/mL', '5130-0'],
    ['ACTIN (SMOOTH MUSCLE) ANTIBODY (IGG)', '', 'Units', '44706-0'],
    ['ACTIN (SMOOTH MUSCLE) ANTIBODY (IGG)', '', 'U', '44706-0'],
    ['ACTIN (SMOOTH MUSCLE) ANTIBODY', '', 'Units', '44706-0'],
    ['F-ACTIN ANTIBODY (IGG)', '', 'Units', '44706-0'],
    ['MITOCHONDRIA M2 ANTIBODY (IGG), EIA', '', 'Units', '14251-3'],
    ['MITOCHONDRIA M2 ANTIBODY (IGG)', '', 'Units', '14251-3'],
    ['MITOCHONDRIAL M2 ANTIBODY (IGG)', '', 'Units', '14251-3'],
    ['MITOCHONDRIAL (M2) ANTIBODY (IGG)', '', 'Units', '14251-3'],
    ['MYELOPEROXIDASE ANTIBODY (MPO)', '', 'AU/mL', '6969-0'],
    ['MYELOPEROXIDASE ANTIBODY', '', 'AU/mL', '6969-0'],
    ['MPO ANTIBODY', '', 'AU/mL', '6969-0'],
    ['MYELOPEROXIDASE ANTIBODY (MPO)', '', 'AI', '6969-0'],
    ['PROTEINASE-3 ANTIBODY', '', 'AU/mL', '6968-2'],
    ['PR3 ANTIBODY', '', 'AU/mL', '6968-2'],
    ['PR-3 ANTIBODY', '', 'AU/mL', '6968-2'],
    ['SERINE PROTEINASE 3 ANTIBODY', '', 'AU/mL', '6968-2'],
    ['PROTEINASE-3 ANTIBODY', '', 'AI', '6968-2'],
    ['LIVER KIDNEY MICROSOMAL (LKM-1) ANTIBODY (IGG)', '', 'AU/mL', '47318-1'],
    ['LIVER KIDNEY MICROSOMAL (LKM-1) ANTIBODY', '', 'AU/mL', '47318-1'],
    ['LKM-1 ANTIBODY (IGG)', '', 'AU/mL', '47318-1'],
    ['LKM-1 ANTIBODY', '', 'AU/mL', '47318-1'],
    ['LIVER KIDNEY MICROSOMAL (LKM-1) ANTIBODY (IGG)', '', 'Units', '47318-1'],
    ['GLOMERULAR BASEMENT MEMBRANE ANTIBODY (IGG)', '', 'AU/mL', '31406-2'],
    ['GLOMERULAR BASEMENT MEMBRANE ANTIBODY', '', 'AU/mL', '31406-2'],
    ['GBM ANTIBODY (IGG)', '', 'AU/mL', '31406-2'],
    ['GBM ANTIBODY', '', 'AU/mL', '31406-2'],
    ['GLOMERULAR BASEMENT MEMBRANE ANTIBODY (IGG)', '', 'AI', '31406-2'],
    ['INTRINSIC FACTOR BLOCKING ANTIBODY', '', '', '31444-3'],
    ['IF BLOCKING ANTIBODY', '', '', '31444-3'],
    ['GLUTAMIC ACID DECARBOXYLASE-65 ANTIBODY', '', 'IU/mL', '56540-8'],
    ['GAD-65 ANTIBODY', '', 'IU/mL', '56540-8'],
    ['GAD65 ANTIBODY', '', 'IU/mL', '56540-8'],
    ['GLUTAMIC ACID DECARBOXYLASE ANTIBODY', '', 'IU/mL', '56540-8'],
    ['21 HYDROXYLASE ANTIBODY', '', '', '85363-0'],
    ['IA-2 ANTIBODY', '', 'U/mL', '56718-0'],
    ['IA-2 AUTOANTIBODY', '', 'U/mL', '56718-0'],
    ['ISLET ANTIGEN 2 ANTIBODY', '', 'U/mL', '56718-0'],
    ['ZINC TRANSPORTER 8 (ZNT8) ANTIBODY', '', 'U/mL', '76651-9'],
    ['ZINC TRANSPORTER 8 ANTIBODY', '', 'U/mL', '76651-9'],
    ['ZNT8 ANTIBODY', '', 'U/mL', '76651-9'],
    ['INSULIN AUTOANTIBODY', '', 'U/mL', '56546-5'],
    ['INSULIN ANTIBODY', '', 'U/mL', '56546-5'],
    ['ACETYLCHOLINE RECEPTOR BINDING ANTIBODY', '', 'nmol/L', '11034-6'],
    ['ACHR BINDING ANTIBODY', '', 'nmol/L', '11034-6'],
    ['ACETYLCHOLINE RECEPTOR (ACHR) BINDING ANTIBODY', '', 'nmol/L', '11034-6'],
    ['AQUAPORIN-4 (AQP4) ANTIBODY (NMO-IGG), ELISA', '', 'U/mL', '68548-7'],
    ['AQUAPORIN-4 ANTIBODY (NMO-IGG), ELISA', '', 'U/mL', '68548-7'],
    ['AQP4 ANTIBODY (NMO-IGG), ELISA', '', 'U/mL', '68548-7'],
    ['AQP4 ANTIBODY, ELISA', '', 'U/mL', '68548-7'],
    ['HMGCR ANTIBODY (IGG)', '', 'Units', '93493-5'],
    ['3-HYDROXY-3-METHYLGLUTARYL-COENZYME A REDUCTASE (HMGCR) ANTIBODY (IGG)', '', 'Units', '93493-5'],
    ['HMGCR ANTIBODY', '', 'Units', '93493-5'],
    ['PHOSPHOLIPASE A2 RECEPTOR (PLA2R) ANTIBODY, ELISA', '', 'RU/mL', '73737-9'],
    ['PHOSPHOLIPASE A2 RECEPTOR ANTIBODY, ELISA', '', 'RU/mL', '73737-9'],
    ['PLA2R ANTIBODY, ELISA', '', 'RU/mL', '73737-9'],
    ['14-3-3 ETA PROTEIN', '', 'ng/mL', '75880-5'],
    ['14-3-3 ETA', '', 'ng/mL', '75880-5'],
  ],
  'Vitamins, minerals and metals': [
    ['VITAMIN K', '', 'ng/mL', '9622-2'],
    ['VITAMIN K1', '', 'ng/mL', '9622-2'],
    ['VITAMIN K', '', 'pg/mL', '9622-2'],
    ['VITAMIN B2 (RIBOFLAVIN)', '', 'nmol/L', '49038-3'],
    ['VITAMIN B2', '', 'nmol/L', '49038-3'],
    ['RIBOFLAVIN', '', 'nmol/L', '49038-3'],
    ['VITAMIN B3', '', 'ng/mL', '18244-4'],
    ['VITAMIN B3 (NIACIN)', '', 'ng/mL', '18244-4'],
    ['VITAMIN B2 (RIBOFLAVIN)', '', 'mcg/L', '2924-9'],
    ['VITAMIN B2 (RIBOFLAVIN)', '', 'ng/mL', '2924-9'],
    ['VITAMIN B5 (PANTOTHENIC ACID)', '', 'mcg/L', '2722-7'],
    ['VITAMIN B5', '', 'mcg/L', '2722-7'],
    ['PANTOTHENIC ACID', '', 'mcg/L', '2722-7'],
    ['VITAMIN B5 (PANTOTHENIC ACID)', '', 'ng/mL', '2722-7'],
    ['VITAMIN B5 (PANTOTHENIC ACID)', '', 'mcg/mL', '2722-7'],
    ['VITAMIN B1 (THIAMINE), PLASMA/SERUM, LC/MS/MS', '', 'nmol/L', '20468-5'],
    ['VITAMIN B1 (THIAMINE), PLASMA/SERUM', '', 'nmol/L', '20468-5'],
    ['VITAMIN B1, PLASMA', '', 'nmol/L', '20468-5'],
    ['CAROTENE', '', 'mcg/dL', '2053-7'],
    ['CAROTENE, TOTAL', '', 'mcg/dL', '2053-7'],
    ['MANGANESE, SERUM', '', 'mcg/L', '5683-8'],
    ['MANGANESE, SERUM/PLASMA', '', 'mcg/L', '5683-8'],
    ['MANGANESE, SERUM', '', 'ng/mL', '5683-8'],
    ['MANGANESE, BLOOD', '', 'mcg/L', '5681-2'],
    ['MANGANESE, WHOLE BLOOD', '', 'mcg/L', '5681-2'],
    ['MANGANESE, BLOOD', '', 'ng/mL', '5681-2'],
    ['COBALT, BLOOD', '', 'mcg/L', '5625-9'],
    ['COBALT, WHOLE BLOOD', '', 'mcg/L', '5625-9'],
    ['COBALT, BLOOD', '', 'ng/mL', '5625-9'],
    ['COBALT, SERUM/PLASMA', '', 'mcg/L', '5627-5'],
    ['COBALT, SERUM', '', 'mcg/L', '5627-5'],
    ['COBALT, SERUM/PLASMA', '', 'ng/mL', '5627-5'],
    ['ZINC, RBC', '', 'mcg/mL', '5761-2'],
    ['RBC ZINC', '', 'mcg/mL', '5761-2'],
    ['ZINC, RED BLOOD CELLS', '', 'mcg/mL', '5761-2'],
    ['ZINC, RBC', '', 'mcg/dL', '5761-2'],
    ['ZINC, RBC', '', 'mcg/L', '5761-2'],
    ['SELENIUM, RBC', '', 'mcg/L', '5723-2'],
    ['RBC SELENIUM', '', 'mcg/L', '5723-2'],
    ['SELENIUM, RED BLOOD CELLS', '', 'mcg/L', '5723-2'],
    ['SELENIUM, RBC', '', 'ng/mL', '5723-2'],
    ['POTASSIUM, RBC', '', 'mmol/L', '2824-1'],
    ['RBC POTASSIUM', '', 'mmol/L', '2824-1'],
    ['POTASSIUM, RED BLOOD CELLS', '', 'mmol/L', '2824-1'],
    ['MOLYBDENUM, BLOOD', '', 'mcg/L', '5696-0'],
    ['MOLYBDENUM, WHOLE BLOOD', '', 'mcg/L', '5696-0'],
    ['MOLYBDENUM, BLOOD', '', 'ng/mL', '5696-0'],
    ['NICKEL, SERUM/PLASMA', '', 'mcg/L', '5702-6'],
    ['NICKEL, SERUM', '', 'mcg/L', '5702-6'],
    ['NICKEL, SERUM/PLASMA', '', 'ng/mL', '5702-6'],
    ['CADMIUM, BLOOD', '', 'mcg/L', '5609-3'],
    ['CADMIUM, WHOLE BLOOD', '', 'mcg/L', '5609-3'],
    ['CADMIUM, BLOOD', '', 'ng/mL', '5609-3'],
    ['THALLIUM, BLOOD', '', 'mcg/L', '5743-0'],
    ['THALLIUM, WHOLE BLOOD', '', 'mcg/L', '5743-0'],
    ['THALLIUM, BLOOD', '', 'ng/mL', '5743-0'],
  ],
  'Heart, blood and clotting': [
    ['TROPONIN I, HIGH SENSITIVITY', '', 'ng/L', '89579-7'],
    ['TROPONIN I HS', '', 'ng/L', '89579-7'],
    ['HIGH SENSITIVITY TROPONIN I', '', 'ng/L', '89579-7'],
    ['HS TROPONIN I', '', 'ng/L', '89579-7'],
    ['CK-MB (CK-2)', '', 'ng/mL', '13969-1'],
    ['CK-MB', '', 'ng/mL', '13969-1'],
    ['CKMB', '', 'ng/mL', '13969-1'],
    ['CK-2', '', 'ng/mL', '13969-1'],
    ['MYOGLOBIN, SERUM', '', 'ng/mL', '2639-3'],
    ['SERUM MYOGLOBIN', '', 'ng/mL', '2639-3'],
    ['GALECTIN-3', '', 'ng/mL', '83099-2'],
    ['GALECTIN-3, SERUM', '', 'ng/mL', '83099-2'],
    ['SDLDL', '', 'mg/dL', '90364-1'],
    ['SMALL DENSE LDL', '', 'mg/dL', '90364-1'],
    ['SMALL DENSE LDL-C', '', 'mg/dL', '90364-1'],
    ['SDLDL-C', '', 'mg/dL', '90364-1'],
    ['SMALL DENSE LDL CHOLESTEROL', '', 'mg/dL', '90364-1'],
    ['NONESTERIFIED FATTY ACIDS (FREE FATTY ACIDS)', '', 'mmol/L', '15066-4'],
    ['NONESTERIFIED FATTY ACIDS', '', 'mmol/L', '15066-4'],
    ['FREE FATTY ACIDS', '', 'mmol/L', '15066-4'],
    ['NEFA', '', 'mmol/L', '15066-4'],
    ['FATTY ACIDS, FREE', '', 'mmol/L', '15066-4'],
    ['HAPTOGLOBIN', '', 'mg/dL', '4542-7'],
    ['ERYTHROPOIETIN', '', 'mIU/mL', '15061-5'],
    ['EPO', '', 'mIU/mL', '15061-5'],
    ['GLUCOSE-6-PHOSPHATE DEHYDROGENASE, QUANTITATIVE', '', 'U/g Hb', '32546-4'],
    ['G6PD, QUANTITATIVE', '', 'U/g Hb', '32546-4'],
    ['G6PD QUANT', '', 'U/g Hb', '32546-4'],
    ['HEMOGLOBIN A2, QUANTITATIVE', '', '%', '4551-8'],
    ['HEMOGLOBIN A2', '', '%', '4551-8'],
    ['HGB A2', '', '%', '4551-8'],
    ['HGB A2, QUANTITATIVE', '', '%', '4551-8'],
    ['ANTITHROMBIN III ACTIVITY', '', '%', '27811-9'],
    ['ANTITHROMBIN ACTIVITY', '', '%', '27811-9'],
    ['PROTEIN C ACTIVITY', '', '%', '27819-2'],
    ['PROTEIN C FUNCTIONAL', '', '%', '27819-2'],
    ['PROTEIN C, CLOTTING', '', '%', '27819-2'],
    ['PROTEIN S ACTIVITY', '', '%', '27822-6'],
    ['PROTEIN S, FUNCTIONAL', '', '%', '27822-6'],
    ['PROTEIN S ANTIGEN, FREE', '', '%', '27821-8'],
    ['PROTEIN S FREE ANTIGEN', '', '%', '27821-8'],
    ['FREE PROTEIN S ANTIGEN', '', '%', '27821-8'],
    ['PROTEIN S, FREE', '', '%', '27821-8'],
    ['ACTIVATED PROTEIN C-RESISTANCE', '', '', '13590-5'],
    ['APC RESISTANCE', '', '', '13590-5'],
    ['APC-R', '', '', '13590-5'],
    ['APCR', '', '', '13590-5'],
    ['FACTOR VIII ACTIVITY, CLOTTING', '', '%', '3209-4'],
    ['VON WILLEBRAND FACTOR ANTIGEN', '', '%', '27816-8'],
    ['VWF ANTIGEN', '', '%', '27816-8'],
    ['VON WILLEBRAND FACTOR AG', '', '%', '27816-8'],
    ['RISTOCETIN COFACTOR', '', '%', '6014-5'],
    ['VWF RISTOCETIN COFACTOR', '', '%', '6014-5'],
    ['RCOF', '', '%', '6014-5'],
    ['THROMBIN CLOTTING TIME', '', 'sec', '3243-3'],
    ['THROMBIN TIME', '', 'sec', '3243-3'],
    ['BETA-2-MICROGLOBULIN, SERUM', '', 'mg/L', '1952-1'],
    ['B2M, SERUM', '', 'mg/L', '1952-1'],
    ['KAPPA LIGHT CHAIN, FREE, SERUM', '', 'mg/L', '36916-5'],
    ['KAPPA FREE LIGHT CHAINS', '', 'mg/L', '36916-5'],
    ['KAPPA FREE LIGHT CHAIN', '', 'mg/L', '36916-5'],
    ['FREE KAPPA LIGHT CHAINS', '', 'mg/L', '36916-5'],
    ['LAMBDA LIGHT CHAIN, FREE, SERUM', '', 'mg/L', '33944-0'],
    ['LAMBDA FREE LIGHT CHAINS', '', 'mg/L', '33944-0'],
    ['LAMBDA FREE LIGHT CHAIN', '', 'mg/L', '33944-0'],
    ['FREE LAMBDA LIGHT CHAINS', '', 'mg/L', '33944-0'],
    ['COMPLEMENT, TOTAL (CH50)', '', 'U/mL', '4532-8'],
    ['COMPLEMENT TOTAL', '', 'U/mL', '4532-8'],
    ['CH50', '', 'U/mL', '4532-8'],
    ['TOTAL COMPLEMENT', '', 'U/mL', '4532-8'],
    ['C1 ESTERASE INHIBITOR, PROTEIN', '', 'mg/dL', '4477-6'],
    ['C1 INHIBITOR PROTEIN', '', 'mg/dL', '4477-6'],
    ['C1 ESTERASE INHIBITOR, FUNCTIONAL', '', '%', '10634-4'],
    ['C1 INHIBITOR, FUNCTIONAL', '', '%', '10634-4'],
  ],
  'Hormones and metabolism': [
    ['T3, REVERSE, LC/MS/MS', '', 'ng/dL', '3052-8'],
    ['T3, REVERSE', '', 'ng/dL', '3052-8'],
    ['REVERSE T3', '', 'ng/dL', '3052-8'],
    ['T3, REVERSE, LC/MS/MS', '', 'pg/mL', '3052-8'],
    ['THYROGLOBULIN, LC/MS/MS', '', 'ng/mL', '3013-0'],
    ['THYROGLOBULIN', '', 'ng/mL', '3013-0'],
    ['GROWTH HORMONE (GH)', '', 'ng/mL', '2963-7'],
    ['GROWTH HORMONE', '', 'ng/mL', '2963-7'],
    ['IGF BINDING PROTEIN-3 (IGFBP-3)', '', 'mg/L', '2483-6'],
    ['IGF BINDING PROTEIN 3', '', 'mg/L', '2483-6'],
    ['IGFBP-3', '', 'mg/L', '2483-6'],
    ['IGF BINDING PROTEIN-3 (IGFBP-3)', '', 'ng/mL', '2483-6'],
    ['GASTRIN', '', 'pg/mL', '2333-3'],
    ['ESTRONE', '', 'pg/mL', '2258-2'],
    ['ESTRIOL, SERUM', '', 'ng/mL', '2251-7'],
    ['DHEA, (DEHYDROEPIANDROSTERONE), UNCONJUGATED', '', 'ng/dL', '2196-4'],
    ['DHEA, UNCONJUGATED', '', 'ng/dL', '2196-4'],
    ['DEHYDROEPIANDROSTERONE, UNCONJUGATED', '', 'ng/dL', '2196-4'],
    ['DHEA, (DEHYDROEPIANDROSTERONE), UNCONJUGATED', '', 'ng/mL', '2196-4'],
    ['PREGNENOLONE, LC/MS', '', 'ng/dL', '2837-3'],
    ['PREGNENOLONE', '', 'ng/dL', '2837-3'],
    ['INHIBIN B', '', 'pg/mL', '34319-4'],
    ['PROINSULIN', '', 'pmol/L', '27882-0'],
    ['GLUCAGON', '', 'pg/mL', '2338-2'],
    ['FRUCTOSAMINE', '', 'umol/L', '15069-8'],
    ['1,5-ANHYDROGLUCITOL (1,5-AG), INTERMEDIATE GLYCEMIC CONTROL', '', 'mcg/mL', '53835-5'],
    ['1,5-ANHYDROGLUCITOL', '', 'mcg/mL', '53835-5'],
    ['1,5-AG', '', 'mcg/mL', '53835-5'],
    ['BETA-HYDROXYBUTYRATE', '', 'mmol/L', '6873-4'],
    ['BETA-HYDROXYBUTYRIC ACID', '', 'mmol/L', '6873-4'],
    ['BETA-HYDROXYBUTYRATE', '', 'mg/dL', '29512-1'],
    ['OSTEOCALCIN, N-MID', '', 'ng/mL', '2697-1'],
    ['OSTEOCALCIN', '', 'ng/mL', '2697-1'],
    ['COLLAGEN TYPE I C-TELOPEPTIDE (CTX)', '', 'pg/mL', '41171-0'],
    ['C-TELOPEPTIDE (CTX)', '', 'pg/mL', '41171-0'],
    ['PROCOLLAGEN TYPE I INTACT N TERMINAL PROPEPTIDE', '', 'mcg/L', '47255-5'],
    ['P1NP', '', 'mcg/L', '47255-5'],
    ['PROCOLLAGEN TYPE I INTACT N TERMINAL PROPEPTIDE', '', 'ng/mL', '47255-5'],
    ['SEROTONIN, SERUM', '', 'ng/mL', '27057-9'],
    ['EPINEPHRINE, PLASMA', '', 'pg/mL', '2230-1'],
    ['NOREPINEPHRINE, PLASMA', '', 'pg/mL', '2666-6'],
    ['DOPAMINE, PLASMA', '', 'pg/mL', '2216-0'],
  ],
  'Inflammation, liver and cancer markers': [
    ['INTERLEUKIN-6 (IL-6), SERUM', '', 'pg/mL', '26881-3'],
    ['INTERLEUKIN-6', '', 'pg/mL', '26881-3'],
    ['IL-6', '', 'pg/mL', '26881-3'],
    ['IL-6, SERUM', '', 'pg/mL', '26881-3'],
    ['TUMOR NECROSIS FACTOR-ALPHA, HIGHLY SENSITIVE', '', 'pg/mL', '3074-2'],
    ['TUMOR NECROSIS FACTOR-ALPHA', '', 'pg/mL', '3074-2'],
    ['TNF-ALPHA', '', 'pg/mL', '3074-2'],
    ['TNF ALPHA, HIGHLY SENSITIVE', '', 'pg/mL', '3074-2'],
    ['TRYPTASE', '', 'mcg/L', '21582-2'],
    ['TRYPTASE', '', 'ng/mL', '21582-2'],
    ['PROCALCITONIN', '', 'ng/mL', '33959-8'],
    ['ANGIOTENSIN CONVERTING ENZYME', '', 'U/L', '2742-5'],
    ['ANGIOTENSIN-1-CONVERTING ENZYME', '', 'U/L', '2742-5'],
    ['ACE', '', 'U/L', '2742-5'],
    ['ALDOLASE', '', 'U/L', '1761-6'],
    ['CHOLINESTERASE, SERUM', '', 'U/L', '2098-2'],
    ['SERUM CHOLINESTERASE', '', 'U/L', '2098-2'],
    ['PSEUDOCHOLINESTERASE', '', 'U/L', '2098-2'],
    ['BILE ACIDS, TOTAL, PREGNANCY, ENZYMATIC', '', 'umol/L', '14628-2'],
    ['BILE ACIDS, TOTAL, PREGNANCY', '', 'umol/L', '14628-2'],
    ['ENHANCED LIVER FIBROSIS (ELF) SCORE', '', '', '88055-9'],
    ['ELF SCORE', '', '', '88055-9'],
    ['ENHANCED LIVER FIBROSIS SCORE', '', '', '88055-9'],
    ['CA 15-3', '', 'U/mL', '6875-9'],
    ['CANCER ANTIGEN 15-3', '', 'U/mL', '6875-9'],
    ['CA 27.29', '', 'U/mL', '17842-6'],
    ['CANCER ANTIGEN 27.29', '', 'U/mL', '17842-6'],
    ['CA27.29', '', 'U/mL', '17842-6'],
    ['HE4, OVARIAN CANCER MONITORING', '', 'pmol/L', '55180-4'],
    ['HE4', '', 'pmol/L', '55180-4'],
    ['HUMAN EPIDIDYMIS PROTEIN 4', '', 'pmol/L', '55180-4'],
    ['CHROMOGRANIN A, LC/MS/MS', '', 'ng/mL', '9811-1'],
    ['CHROMOGRANIN A', '', 'ng/mL', '9811-1'],
    ['NEURON SPECIFIC ENOLASE (NSE), SERUM', '', 'ng/mL', '15060-7'],
    ['NEURON SPECIFIC ENOLASE', '', 'ng/mL', '15060-7'],
  ],
  'Urine, stool and saliva': [
    ['CREATININE, RANDOM URINE', '', 'mg/dL', '2161-8'],
    ['ALBUMIN, URINE', '', 'mg/dL', '14957-5'],
    ['ALBUMIN, RANDOM URINE', '', 'mg/dL', '14957-5'],
    ['ALBUMIN/CREATININE RATIO, RANDOM URINE', '', 'mg/g creat', '9318-7'],
    ['ALBUMIN/CREATININE RATIO, URINE', '', 'mg/g creat', '9318-7'],
    ['PROTEIN, TOTAL, URINE', '', 'mg/dL', '2888-6'],
    ['PROTEIN, TOTAL, RANDOM URINE', '', 'mg/dL', '2888-6'],
    ['TOTAL PROTEIN, RANDOM URINE', '', 'mg/dL', '2888-6'],
    ['PROTEIN/CREATININE RATIO, RANDOM URINE', '', 'mg/g creat', '2890-2'],
    ['PROTEIN/CREATININE RATIO, URINE', '', 'mg/g creat', '2890-2'],
    ['PROTEIN/CREATININE RATIO', 'PROTEIN, TOTAL, RANDOM URINE WITH CREATININE', 'mg/g creat', '2890-2'],
    ['CALPROTECTIN, STOOL', '', 'mcg/g', '38445-3'],
    ['CALPROTECTIN, FECAL', '', 'mcg/g', '38445-3'],
    ['FECAL CALPROTECTIN', '', 'mcg/g', '38445-3'],
    ['LACTOFERRIN, QN, STOOL', '', 'mcg/mL', '42924-1'],
    ['LACTOFERRIN, QUANTITATIVE, STOOL', '', 'mcg/mL', '42924-1'],
    ['ALPHA-1-ANTITRYPSIN, FECES', '', 'mg/dL', '9407-8'],
    ['ALPHA-1-ANTITRYPSIN, RANDOM FECES', '', 'mg/dL', '9407-8'],
    ['ALPHA-1-ANTITRYPSIN, STOOL', '', 'mg/dL', '9407-8'],
    ['FECAL GLOBIN BY IMMUNOCHEMISTRY (INSURE)', '', '', '29771-3'],
    ['FECAL GLOBIN BY IMMUNOCHEMISTRY', '', '', '29771-3'],
    ['FECAL GLOBIN', '', '', '29771-3'],
    ['PANCREATIC ELASTASE-1', '', 'mcg/g', '25907-7'],
    ['PANCREATIC ELASTASE', '', 'mcg/g', '25907-7'],
    ['FECAL ELASTASE', '', 'mcg/g', '25907-7'],
    ['ELASTASE-1, FECAL', '', 'mcg/g', '25907-7'],
    ['HELICOBACTER PYLORI ANTIGEN, EIA, STOOL', '', '', '17780-8'],
    ['HELICOBACTER PYLORI ANTIGEN, STOOL', '', '', '17780-8'],
    ['H. PYLORI ANTIGEN, STOOL', '', '', '17780-8'],
    ['GIARDIA ANTIGEN, EIA, STOOL', '', '', '6412-1'],
    ['GIARDIA ANTIGEN, STOOL', '', '', '6412-1'],
    ['CORTISOL, LC/MS, SALIVA', '', 'mcg/dL', '2142-8'],
    ['CORTISOL, SALIVA', '', 'mcg/dL', '2142-8'],
    ['CORTISOL, SALIVARY', '', 'mcg/dL', '2142-8'],
    ['SALIVARY CORTISOL', '', 'mcg/dL', '2142-8'],
    ['CITRIC ACID, URINE', '', 'mg/L', '2128-7'],
    ['CITRIC ACID, RANDOM URINE', '', 'mg/L', '2128-7'],
    ['CITRIC ACID, URINE', '', 'mg/dL', '2128-7'],
    ['CITRIC ACID/CREATININE RATIO, URINE', '', 'mg/g creat', '13722-4'],
    ['CITRIC ACID/CREATININE RATIO, RANDOM URINE', '', 'mg/g creat', '13722-4'],
    ['PORPHOBILINOGEN, QUANTITATIVE, RANDOM URINE', '', 'umol/L', '2811-8'],
    ['PORPHOBILINOGEN, RANDOM URINE', '', 'umol/L', '2811-8'],
    ['PBG, RANDOM URINE', '', 'umol/L', '2811-8'],
    ['PORPHOBILINOGEN, QUANTITATIVE, RANDOM URINE', '', 'mg/L', '24446-7'],
  ],
};

/** The entries exist and no two share a code: look-alikes keep codes of their own. */
function differ(...ids) {
  const tests = load().tests;
  const entries = ids.map((id) => tests.find((e) => e.id === id));
  entries.forEach((e, i) => assert.ok(e, ids[i]));
  // One entry may print one code under several units.
  const codes = entries.flatMap((e) => [...new Set(Object.values(e.codes))]);
  assert.equal(new Set(codes).size, codes.length, ids.join(', '));
}

test('Quest prints it, the dictionary knows it', () => {
  const dict = createDictionary(load());
  for (const [name, heading, unit, loinc] of Object.values(QUEST_TESTS).flat()) {
    const entry = dict.match(name, heading);
    assert.ok(entry, name);
    assert.equal(codeFor(entry, normalizeUnit(unit)), loinc, name);
  }
});

test('a name that another test also goes by matches nothing', () => {
  const dict = createDictionary(load());
  for (const n of ['SEROTONIN', 'HIV-1 RNA', 'HEPATITIS C VIRAL RNA', 'HEPATITIS B VIRUS DNA', 'FACTOR VIII ACTIVITY', 'TCT', 'NSE']) assert.equal(dict.match(n), null, n);
  for (const n of ['COBALT', 'LACTOFERRIN', 'LACTOFERRIN, STOOL', 'ETHANOL', 'ALCOHOL', 'C1 ESTERASE INHIBITOR', 'C1 INHIBITOR', '21 HYDROXYLASE']) assert.equal(dict.match(n), null, n);
  // Whole blood is the more common test, in the same unit.
  for (const heading of ['', 'VITAMIN B1 (THIAMINE), BLOOD, LC/MS/MS']) assert.notEqual(dict.match('VITAMIN B1 (THIAMINE)', heading)?.id, 'vitamin-b1', heading);
});

test('the unit US labs usually print comes first', () => {
  const entries = load().tests;
  for (const [id, unit] of Object.entries({
    'rubella-igg-antibody': '{index}', 'mpo-antibody': '{AI}', 'proteinase-3-antibody': '{AI}', 'gbm-antibody': '{AI}', 'lkm-1-antibody': "[arb'U]",
  })) assert.equal(Object.keys(entries.find((e) => e.id === id).codes)[0], unit, id);
});

test('medications: look-alikes have codes of their own', () => {
  differ('valproic-acid', 'valproic-acid-free');
  differ('phenytoin', 'phenytoin-free');
  differ('vancomycin', 'vancomycin-peak', 'vancomycin-trough');
  differ('sertraline', 'desmethylsertraline');
  differ('nicotine', 'cotinine');
});

test('a blood level is never the answer under a urine heading', () => {
  const dict = createDictionary(load());
  for (const n of ['LITHIUM', 'DIGOXIN', 'GABAPENTIN']) assert.equal(dict.match(n, 'DRUG MONITORING, URINE'), null, n);
  for (const heading of ['ALCOHOL, ETHYL, URINE', 'DRUG SCREEN, 10 PANEL']) assert.equal(dict.match('ALCOHOL, ETHYL', heading), null, heading);
});

test('new allergens match only as IgE', () => {
  const dict = createDictionary(load());
  for (const n of ['APPLE', 'BANANA', 'BEEF', 'HORSE DANDER', 'LATEX', 'HONEY BEE', 'FIRE ANT', 'MOSQUITO']) {
    assert.deepEqual(Object.keys(dict.match(n, 'ALLERGEN SPECIFIC IGE PANEL')?.codes ?? {}), ['kU/L'], n);
    for (const heading of ['', 'COMPREHENSIVE METABOLIC PANEL', 'FOOD SPECIFIC IGG ALLERGY (ADULT) PANEL']) assert.equal(dict.match(n, heading), null, `${n} in "${heading}"`);
  }
  for (const n of ['TOMATO', 'CASEIN', 'YEAST']) {
    assert.deepEqual(Object.keys(dict.match(n, 'ALLERGEN SPECIFIC IGE PANEL').codes), ['kU/L'], n);
    assert.deepEqual(Object.keys(dict.match(n, 'FOOD SPECIFIC IGG ALLERGY (ADULT) PANEL').codes), ['ug/mL'], n);
  }
  assert.equal(dict.match('YEAST', 'URINALYSIS, COMPLETE').id, 'urine-yeast');
});

test('every allergen matches only as IgE', () => {
  const entries = load().tests.filter((e) => 'kU/L' in e.codes && [e.name, ...e.aliases].some((n) => /\bige\b/i.test(n)));
  assert.ok(entries.length > 100);
  // Total IgE has the same unit, and is no allergen.
  assert.deepEqual(entries.filter((e) => e.context !== 'IGE').map((e) => e.id), ['immunoglobulin-e']);
});

test('the class of an allergy result is not a test', () => {
  const dict = createDictionary(load());
  for (const heading of ['', 'BARLEY (F6) IGE', 'ALLERGEN SPECIFIC IGE PANEL']) assert.equal(dict.match('CLASS', heading), null);
});

test('infections: look-alikes have codes of their own', () => {
  differ('hepatitis-b-surface-antibody', 'hepatitis-b-surface-antibody-quantitative');
  differ('hepatitis-b-core-antibody', 'hepatitis-b-core-antibody-igm');
  differ('hepatitis-be-antigen', 'hepatitis-be-antibody', 'hepatitis-b-surface-antigen');
  differ('parvovirus-b19-igg-antibody', 'parvovirus-b19-igm-antibody');
  differ('toxoplasma-igg-antibody', 'toxoplasma-igm-antibody');
  differ('mycoplasma-pneumoniae-igg-antibody', 'mycoplasma-pneumoniae-igm-antibody');
  differ('west-nile-virus-igg-antibody', 'west-nile-virus-igm-antibody');
});

test('vitamins, metals and clotting: look-alikes have codes of their own', () => {
  differ('manganese-serum', 'manganese-blood');
  differ('protein-s-activity', 'protein-s-antigen-free', 'protein-c-activity');
  differ('kappa-light-chain-free', 'lambda-light-chain-free');
  differ('cobalt-serum', 'cobalt-blood');
  differ('c1-esterase-inhibitor-protein', 'c1-esterase-inhibitor-functional');
  differ('troponin-i-hs', 'troponin-t-hs');
});

test('zinc, selenium and potassium under their own red cell heading are the red cell tests', () => {
  const dict = createDictionary(load());
  for (const n of ['ZINC', 'SELENIUM', 'POTASSIUM']) {
    const id = n.toLowerCase();
    for (const [name, heading] of [[`${n}, RBC`, ''], [n, `${n}, RBC`], [`RBC ${n}`, ''], [n, `${n}, RED BLOOD CELL`]]) {
      assert.equal(dict.match(name, heading)?.id, `${id}-rbc`, `${name} under "${heading}"`);
    }
    assert.equal(dict.match(n)?.id, id);
    assert.equal(dict.match(n, 'CBC (INCLUDES DIFF/PLT) RBC')?.id, id, 'a heading that only says RBC');
    differ(id, `${id}-rbc`);
  }
});

test('a viral load in words keeps its code', () => {
  const entries = load().tests;
  for (const id of ['hiv-1-viral-load', 'hepatitis-b-viral-load', 'hepatitis-c-viral-load', 'cmv-viral-load', 'ebv-viral-load']) {
    const { codes } = entries.find((e) => e.id === id);
    const [unit] = Object.keys(codes);
    assert.notEqual(unit, '', id);
    assert.equal(codes[''], codes[unit], id);
  }
});

test('hormones, cancer markers, stool and saliva: look-alikes have codes of their own', () => {
  differ('t3-reverse', 't3-free', 't3-total');
  differ('thyroglobulin', 'thyroglobulin-antibodies');
  differ('dhea', 'dhea-sulfate');
  differ('cortisol-saliva', 'cortisol-total');
  differ('insulin', 'proinsulin');
  differ('estrone', 'estradiol', 'estriol');
  differ('epinephrine-plasma', 'norepinephrine-plasma', 'dopamine-plasma');
  differ('ca-15-3', 'ca-27-29', 'ca-19-9', 'ca-125', 'calcium');
  differ('il-6', 'tnf-alpha');
  differ('h-pylori-antigen-stool', 'h-pylori-breath-test');
  differ('alpha-1-antitrypsin-stool', 'alpha-1-antitrypsin');
  differ('urine-albumin', 'urine-albumin-creatinine-ratio', 'urine-protein-creatinine-ratio');
});

test('cortisol and alpha-1 antitrypsin without a specimen are the blood tests', () => {
  const dict = createDictionary(load());
  assert.equal(dict.match('CORTISOL, TOTAL')?.id, 'cortisol-total');
  assert.equal(dict.match('ALPHA-1-ANTITRYPSIN, QUANT')?.id, 'alpha-1-antitrypsin');
});

test('stool tests match under the titles of their own orders', () => {
  const dict = createDictionary(load());
  assert.equal(dict.match('ALPHA-1-ANTITRYPSIN, FECES', 'ALPHA-1-ANTITRYPSIN, RANDOM FECES')?.id, 'alpha-1-antitrypsin-stool');
  assert.equal(dict.match('LACTOFERRIN, QN, STOOL', 'LACTOFERRIN, QUANTITATIVE, STOOL')?.id, 'lactoferrin-stool');
});

test('a protein/creatinine ratio that does not say urine matches only under a urine heading', () => {
  const dict = createDictionary(load());
  for (const heading of ['', 'COMPREHENSIVE METABOLIC PANEL', 'PROTEIN, TOTAL, PLEURAL FLUID']) assert.equal(dict.match('PROTEIN/CREATININE RATIO', heading), null, heading);
  assert.equal(dict.match('PROTEIN/CREATININE RATIO, RANDOM URINE', 'CHEMISTRY')?.id, 'urine-protein-creatinine-ratio');
});

test('a urinalysis dipstick protein stays the dipstick; the amount in mg/dL is its own test', () => {
  const dict = createDictionary(load());
  assert.equal(dict.match('PROTEIN', 'URINALYSIS')?.id, 'urine-protein');
  assert.equal(dict.match('PROTEIN, TOTAL, RANDOM URINE')?.id, 'urine-protein-total');
  assert.equal(dict.match('PROTEIN, TOTAL, RANDOM URINE', 'URINALYSIS')?.id, 'urine-protein-total');
});
