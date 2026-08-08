import React, { useState } from 'react';
import { Search, MapPin, Hash, Key, Play, AlertCircle, Inbox, ExternalLink, Phone, Star, Download } from 'lucide-react';
import './index.css';

// Type definitions
interface Lead {
  title?: string;
  website?: string;
  phone?: string;
  phoneUnformatted?: string;
  address?: string;
  categoryName?: string;
  url?: string;
  totalScore?: number;
  reviewsCount?: number;
  email?: string;
  emails?: string[];
}

function App() {
  // Form State
  const [apiKey, setApiKey] = useState('');
  const [query, setQuery] = useState('Restaurant');
  const [location, setLocation] = useState('New York, NY');
  const [maxLeads, setMaxLeads] = useState(10);

  // Execution State
  const [isLoading, setIsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);

  // Helpers
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const exportToCSV = () => {
    if (leads.length === 0) return;
    const headers = ['Business Name', 'Category', 'Rating', 'Reviews Count', 'Phone', 'Website', 'Emails', 'Address'];
    const csvRows = [headers.join(',')];
    
    for (const lead of leads) {
      const emailStr = lead.email || (lead.emails && lead.emails.length > 0 ? lead.emails.join('; ') : '');
      const row = [
        `"${(lead.title || '').replace(/"/g, '""')}"`,
        `"${(lead.categoryName || '').replace(/"/g, '""')}"`,
        lead.totalScore || '',
        lead.reviewsCount || 0,
        `"${(lead.phone || '').replace(/"/g, '""')}"`,
        `"${(lead.website || '').replace(/"/g, '""')}"`,
        `"${emailStr.replace(/"/g, '""')}"`,
        `"${(lead.address || '').replace(/"/g, '""')}"`
      ];
      csvRows.push(row.join(','));
    }
    
    const csvData = csvRows.join('\n');
    const blob = new Blob([csvData], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('hidden', '');
    a.setAttribute('href', url);
    a.setAttribute('download', 'leads.csv');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleGenerateLeads = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey || !query || !location) {
      setError('Please fill out all required fields.');
      return;
    }

    setError(null);
    setIsLoading(true);
    setLeads([]);
    setStatusMessage('Starting Apify Actor...');

    try {
      // 1. Start the Actor Run
      const startRes = await fetch(
        `https://api.apify.com/v2/acts/compass~crawler-google-places/runs?token=${apiKey}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            searchStringsArray: [query],
            locationQuery: location,
            maxCrawledPlacesPerSearch: Number(maxLeads),
            maximumLeadsEnrichmentRecords: Number(maxLeads),
            scrapeCompanyContacts: true,
            language: 'en',
          }),
        }
      );

      if (!startRes.ok) {
        const errorData = await startRes.json().catch(() => ({}));
        throw new Error(errorData.error?.message || 'Failed to start the Apify actor. Check your API token.');
      }

      const startData = await startRes.json();
      const runId = startData.data.id;
      const defaultDatasetId = startData.data.defaultDatasetId;

      setStatusMessage('Scraping in progress... This may take a minute or two.');

      // 2. Poll for Status
      let runStatus = startData.data.status;
      while (runStatus === 'READY' || runStatus === 'RUNNING') {
        await sleep(5000); // Poll every 5 seconds
        
        const statusRes = await fetch(
          `https://api.apify.com/v2/acts/compass~crawler-google-places/runs/${runId}?token=${apiKey}`
        );
        
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          runStatus = statusData.data.status;
          
          if (runStatus === 'FAILED' || runStatus === 'ABORTED' || runStatus === 'TIMED-OUT') {
            throw new Error(`The scraping run ended with status: ${runStatus}`);
          }
        } else {
          // If polling fails temporarily, we just continue in the next loop
          console.warn('Failed to fetch run status, retrying...');
        }
      }

      setStatusMessage('Run completed! Fetching leads data...');

      // 3. Fetch Dataset Items
      const itemsRes = await fetch(
        `https://api.apify.com/v2/datasets/${defaultDatasetId}/items?token=${apiKey}`
      );
      
      if (!itemsRes.ok) {
        throw new Error('Failed to fetch the resulting dataset.');
      }

      const itemsData = await itemsRes.json();
      setLeads(itemsData);
      setStatusMessage('');
      
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
      setStatusMessage('');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="app-container">
      <header className="header">
        <h1>LeadFlow Pro</h1>
        <p>Automated Google Maps Lead Generation powered by Apify</p>
      </header>

      <main>
        {/* Configuration Card */}
        <section className="glass-card">
          <form onSubmit={handleGenerateLeads}>
            <div className="form-grid">
              <div className="form-group">
                <label>Apify API Token</label>
                <div style={{ position: 'relative' }}>
                  <Key size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                  <input
                    type="password"
                    className="input-field"
                    style={{ paddingLeft: '2.5rem', width: '100%' }}
                    placeholder="apify_api_..."
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Search Keyword</label>
                <div style={{ position: 'relative' }}>
                  <Search size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className="input-field"
                    style={{ paddingLeft: '2.5rem', width: '100%' }}
                    placeholder="e.g. Plumbers"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Location</label>
                <div style={{ position: 'relative' }}>
                  <MapPin size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className="input-field"
                    style={{ paddingLeft: '2.5rem', width: '100%' }}
                    placeholder="e.g. Austin, TX"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Max Leads</label>
                <div style={{ position: 'relative' }}>
                  <Hash size={18} style={{ position: 'absolute', left: '12px', top: '14px', color: 'var(--text-muted)' }} />
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    className="input-field"
                    style={{ paddingLeft: '2.5rem', width: '100%' }}
                    value={maxLeads}
                    onChange={(e) => setMaxLeads(Number(e.target.value))}
                    required
                  />
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '1.5rem', padding: '1rem', background: 'rgba(255,255,255,0.05)', borderRadius: 'var(--radius-md)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Estimated Cost</strong>
                <span style={{ fontSize: '1.25rem', fontWeight: 600, color: 'var(--success)' }}>
                  ${(maxLeads * 0.005).toFixed(2)}
                </span>
              </div>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>*Based on approx $5 per 1000 leads</span>
            </div>

            {error && (
              <div className="error-message">
                <AlertCircle size={20} />
                <span>{error}</span>
              </div>
            )}

            <button type="submit" className="btn-primary" disabled={isLoading}>
              {isLoading ? (
                <>
                  <div className="spinner"></div>
                  {statusMessage || 'Processing...'}
                </>
              ) : (
                <>
                  <Play size={20} />
                  Generate Leads
                </>
              )}
            </button>
          </form>
        </section>

        {/* Results Section */}
        {leads.length > 0 && (
          <section className="results-section glass-card">
            <div className="results-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <h2>Generated Leads</h2>
                <span className="status-badge">{leads.length} Found</span>
              </div>
              <button type="button" onClick={exportToCSV} className="btn-primary" style={{ width: 'auto', padding: '0.5rem 1rem', fontSize: '0.9rem', background: 'rgba(255,255,255,0.1)' }}>
                <Download size={16} /> Export CSV
              </button>
            </div>

            <div className="table-container">
              <table>
                <thead>
                  <tr>
                    <th>Business Name</th>
                    <th>Category</th>
                    <th>Rating</th>
                    <th>Phone</th>
                    <th>Emails</th>
                    <th>Website</th>
                    <th>Address</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead, index) => (
                    <tr key={index}>
                      <td style={{ fontWeight: 500 }}>
                        {lead.url ? (
                          <a href={lead.url} target="_blank" rel="noopener noreferrer" className="link">
                            {lead.title || 'N/A'}
                          </a>
                        ) : (
                          lead.title || 'N/A'
                        )}
                      </td>
                      <td>{lead.categoryName || 'N/A'}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <Star size={14} color="#fbbf24" />
                          {lead.totalScore ? lead.totalScore.toFixed(1) : 'N/A'} 
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            ({lead.reviewsCount || 0})
                          </span>
                        </div>
                      </td>
                      <td>
                        {lead.phone ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Phone size={14} color="var(--text-muted)" />
                            <a href={`tel:${lead.phoneUnformatted || lead.phone}`} className="link">
                              {lead.phone}
                            </a>
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>N/A</span>
                        )}
                      </td>
                      <td>
                        {lead.email || (lead.emails && lead.emails.length > 0) ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', fontSize: '0.85rem' }}>
                            {lead.email ? <span>{lead.email}</span> : lead.emails?.map((email, idx) => (
                              <span key={idx}>{email}</span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>N/A</span>
                        )}
                      </td>
                      <td>
                        {lead.website ? (
                          <a href={lead.website} target="_blank" rel="noopener noreferrer" className="link" style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            Visit <ExternalLink size={14} />
                          </a>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>N/A</span>
                        )}
                      </td>
                      <td style={{ maxWidth: '250px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={lead.address}>
                        {lead.address || 'N/A'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Empty State */}
        {!isLoading && leads.length === 0 && !error && (
          <div className="empty-state">
            <Inbox />
            <h3>No Leads Yet</h3>
            <p>Configure your search and click "Generate Leads" to populate this dashboard.</p>
          </div>
        )}
      </main>

      <footer style={{ textAlign: 'center', marginTop: 'auto', paddingTop: '3rem', paddingBottom: '1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
        <p>Powered by <strong style={{ color: 'var(--text-primary)' }}>Tejantra</strong></p>
      </footer>
    </div>
  );
}

export default App;
