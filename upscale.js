const waifu2x = require("waifu2x").default;

let imageIndex = 1;
const image = `./images/${imageIndex}.jpg`
const exportImage = `./upscaled/${imageIndex}.png`
console.log({image, exportImage});
waifu2x
  .upscaleImage(
    image,
    exportImage,
    {
      noise: 3,
      scale: 2,
      mode: "noise-scale"
    }
  )
  .then(() => {
    console.log("Done:", imageIndex);
    imageIndex++;
  })
  .catch((err) => {
    console.error("Error:", err);
  });