const currency = new Intl.NumberFormat('en-RW', { style: 'currency', currency: 'RWF', maximumFractionDigits: 0 });
document.getElementById('today').textContent = new Intl.DateTimeFormat('en-RW', { dateStyle: 'full' }).format(new Date());

async function loadDashboard() {
  const message = document.getElementById('message');
  message.textContent = '';
  try {
    const [productsResponse, reportResponse] = await Promise.all([
      fetch('/api/products'),
      fetch('/api/reports/daily')
    ]);
    if (!productsResponse.ok || !reportResponse.ok) throw new Error('Unable to load store data. Please try again.');
    const products = await productsResponse.json();
    const report = await reportResponse.json();
    document.getElementById('products').innerHTML = products.map(product => `
      <tr><td>${escapeHtml(product.name)}</td><td>${escapeHtml(product.sku)}</td>
      <td>${escapeHtml(product.category)}</td><td>${currency.format(product.price)}</td>
      <td>${product.stock} units</td><td><span class="stock ${product.stock < 15 ? 'low' : ''}">${product.stock < 15 ? 'Low stock' : 'In stock'}</span></td></tr>
    `).join('');
    document.getElementById('revenue').textContent = currency.format(report.revenue);
    document.getElementById('transactions').textContent = report.transactions;
    document.getElementById('points').textContent = report.points_earned;
  } catch (error) {
    message.textContent = error.message;
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

document.getElementById('refresh').addEventListener('click', loadDashboard);
loadDashboard();
