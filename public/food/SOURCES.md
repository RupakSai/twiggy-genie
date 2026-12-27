# Twiggy food photography

The catalog has no image fields. The hero and food thumbnails were generated for this project with OpenAI ImageGen. They are representative imagery for the catalog's food families. They do not depict the synthetic restaurants or promise serving sizes, ingredients, allergen safety, or Jain preparation. The catalog also includes individually credited Creative Commons photographs from Wikimedia Commons. [OpenAI output terms](https://openai.com/policies/terms-of-use/)

- `../discovery-table.webp` uses the previously generated Indian meal editorial hero.
- The food tiles were generated in aligned contact sheets, with each numbered cell specified as a distinct dish. The selected cells were cropped at their boundaries and encoded to 360 px WebP files for use with Next.js Image.
- Food families and cuisine thumbnails map in `app/food.tsx`. Listings without a verified representative match remain text-first. The app uses vegetarian imagery for vegetarian mode, with seafood imagery omitted when a suitable photo is unavailable.

Brief used with the built-in tool: photographic Indian food in natural window light, centered on each plate, with no text, people, watermarks, restaurant branding, or identifiable restaurant premises. The representative families include dosa, paneer curry, vegetarian biryani, Hakka noodles, street food, quinoa salad, Indian desserts, grilled chicken, grilled fish, egg rice, meat and egg biryanis, butter chicken, idli, medu vada, brownie, fruit custard, prawn curry, crab masala, chole bhature, dal makhani, and additional named counter-service dishes.

## Wikimedia Commons

Each photo was resized, cropped for card proportions, and converted to WebP. The photo adaptations retain their respective source licenses. The Wikimedia images, like the generated images, are representative.

| Local file | Original and creator | License |
| --- | --- | --- |
| `commons-hyderabad-dosa.webp` | [South Indian street-style masala dosa served with sambar and chutney on a steel plate in Hyderabad, India.jpg](https://commons.wikimedia.org/wiki/File:South_Indian_street-style_masala_dosa_served_with_sambar_and_chutney_on_a_steel_plate_in_Hyderabad,_India.jpg) by Dev Jadiya | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-idli.webp` | [Idli Sambar(South Indian).jpg](https://commons.wikimedia.org/wiki/File:Idli_Sambar(South_Indian).jpg) by Faruq Sayyed | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-idli-plate.webp` | [Idli sambar.2.jpg](https://commons.wikimedia.org/wiki/File:Idli_sambar.2.jpg) by Simranjeet Sidhu | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-tiffin.webp` | [South Indian Tiffin Items 2.jpg](https://commons.wikimedia.org/wiki/File:South_Indian_Tiffin_Items_2.jpg) by Sushant savla | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-vada-pav.webp` | [Vada Pav.jpg](https://commons.wikimedia.org/wiki/File:Vada_Pav.jpg) by Deepeshmd | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) |
| `commons-hyderabad-biryani.webp` | [ChickenBiryani.jpg](https://commons.wikimedia.org/wiki/File:ChickenBiryani.jpg) by Delhifoodwalks | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-chicken-biryani.webp` | [Chicken biriyani.jpg](https://commons.wikimedia.org/wiki/File:Chicken_biriyani.jpg) by Hrishikes | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-vegetable-biryani.webp` | [Vegetable Biryani IMG 001.jpg](https://commons.wikimedia.org/wiki/File:Vegetable_Biryani_IMG_001.jpg) by Phadke09 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-paneer-butter.webp` | [Paneer Tikka Butter Massala.jpg](https://commons.wikimedia.org/wiki/File:Paneer_Tikka_Butter_Massala.jpg) by Shubham2007chaudhary | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-chole.webp` | [Chole Bhature - North India.jpg](https://commons.wikimedia.org/wiki/File:Chole_Bhature_-_North_India.jpg) by Avinashvh1n1 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-noodles.webp` | [Veg Hakka Noodles.jpg](https://commons.wikimedia.org/wiki/File:Veg_Hakka_Noodles.jpg) by अम्बिका साव | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-gulab.webp` | [Gulab jamun photographed in Kolkata, West Bengal, India.jpg](https://commons.wikimedia.org/wiki/File:Gulab_jamun_photographed_in_Kolkata,_West_Bengal,_India.jpg) by Billjones94 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-gulab-plate.webp` | [Two Gulab Jamun in a plate 01.jpg](https://commons.wikimedia.org/wiki/File:Two_Gulab_Jamun_in_a_plate_01.jpg) by Suyash.dwivedi | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-quinoa.webp` | [Quinoa Salad (140491457).jpeg](https://commons.wikimedia.org/wiki/File:Quinoa_Salad_(140491457).jpeg) by J Doll | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0) |
| `commons-rasmalai.webp` | [Mela Rasmalai (4688397958).jpg](https://commons.wikimedia.org/wiki/File:Mela_Rasmalai_(4688397958).jpg) by snowpea&bokchoi | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) |
| `commons-rasmalai-plate.webp` | [Rasmalai Secretlondon 09.jpg](https://commons.wikimedia.org/wiki/File:Rasmalai_Secretlondon_09.jpg) by Secretlondon | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0) |
| `commons-thali-coastal.webp` | [SOUTH INDIAN VEGETARIAN THALI.jpg](https://commons.wikimedia.org/wiki/File:SOUTH_INDIAN_VEGETARIAN_THALI.jpg) by Kaynatkazi | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-thali.webp` | [North Indian Veg Thali.jpg](https://commons.wikimedia.org/wiki/File:North_Indian_Veg_Thali.jpg) by Asif Saleh | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-sprouts.webp` | [Sprout chaat.jpg](https://commons.wikimedia.org/wiki/File:Sprout_chaat.jpg) by Sraddhs | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-manchurian.webp` | [Veg manchurian Balls.jpg](https://commons.wikimedia.org/wiki/File:Veg_manchurian_Balls.jpg) by Fatimahope | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-chikki.webp` | [Peanut Chikki.JPG](https://commons.wikimedia.org/wiki/File:Peanut_Chikki.JPG) by Zeel Patel | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-prawn-curry.webp` | [Prawn Curry.JPG](https://commons.wikimedia.org/wiki/File:Prawn_Curry.JPG) by Ravirajdayal | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-crab-curry.webp` | [Nadan Njandu Curry.JPG](https://commons.wikimedia.org/wiki/File:Nadan_Njandu_Curry.JPG) by OdetomyLife | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
| `commons-fish-fry.webp` | [Meen Varuthathu.jpg](https://commons.wikimedia.org/wiki/File:Meen_Varuthathu.jpg) by Muskansriv317 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0) |
