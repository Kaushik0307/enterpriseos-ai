const { publicPreview } = require('../server');

publicPreview().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
