// Ayudantes de interfaz comunes a los escenarios reales.
export async function logoutViaUi(page) {
  const logout = page.getByRole('button', { name: 'Cerrar sesión' }).or(page.getByRole('menuitem', { name: 'Cerrar sesión' })).first();
  if (!(await logout.isVisible().catch(() => false))) {
    const userMenu = page.getByRole('button', { name: /Demostración/ }).first();
    if (await userMenu.isVisible().catch(() => false)) await userMenu.click();
    else await page.getByRole('button', { name: 'Abrir menú' }).first().click();
  }
  await logout.click({ timeout: 8000 });
}

/** Texto visible normalizado de la página. */
export async function bodyText(page) {
  return (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
}
