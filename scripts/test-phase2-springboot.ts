import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { analyzeJavaMavenCodebase } from '../src/engine/javaMavenAnalyzer';
import { analyzeCodebaseFiles, analyzeCodebaseZip } from '../src/engine/codebaseAnalyzer';
import { reconstructArchitecture } from '../src/engine/architectureReconstructor';
import { classifyComponent } from '../src/engine/componentClassifier';

interface CaseResult {
  id: string;
  name: string;
  status: 'PASS' | 'FAIL';
  durationMs: number;
  details: string;
}

async function runCase(
  results: CaseResult[],
  id: string,
  name: string,
  fn: () => Promise<string> | string
) {
  const start = Date.now();
  try {
    const details = await fn();
    results.push({ id, name, status: 'PASS', durationMs: Date.now() - start, details });
    console.log(`[PASS] ${id}: ${name} (${Date.now() - start}ms) — ${details}`);
  } catch (err: any) {
    const msg = err?.message || String(err);
    results.push({ id, name, status: 'FAIL', durationMs: Date.now() - start, details: msg });
    console.error(`[FAIL] ${id}: ${name} — ${msg}`);
  }
}

async function main() {
  console.log('===================================================================');
  console.log('TRACEIQ PHASE 2: SPRING BOOT PARSER ENHANCEMENT TEST SUITE');
  console.log('===================================================================\n');

  const results: CaseResult[] = [];

  // SB-01: Controllers & RequestMapping variants
  await runCase(results, 'SB-01', '@RestController / @Controller / @RequestMapping / HTTP verb mappings', () => {
    const res = analyzeJavaMavenCodebase([
      {
        path: 'src/main/java/com/acme/api/OrderController.java',
        content: `package com.acme.api;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/orders")
public class OrderController {
    @GetMapping("/{id}")
    public String getOrder(@PathVariable String id) { return id; }

    @RequestMapping(value = "/search", method = RequestMethod.POST)
    public String searchOrders() { return "ok"; }

    @DeleteMapping("/{id}")
    public void cancelOrder(@PathVariable String id) {}
}
`,
      },
      {
        path: 'src/main/java/com/acme/web/HealthPageController.java',
        content: `package com.acme.web;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PutMapping;

@Controller
public class HealthPageController {
    @PutMapping("/status/refresh")
    public String refresh() { return "status"; }
}
`,
      },
    ]);

    const exposes = res.relationships.filter((r) => r.type === 'EXPOSES');
    const apiTargets = new Set(exposes.map((r) => r.target));
    assert.ok(apiTargets.has('api-get-api-v1-orders-param-id'), `Missing GET /api/v1/orders/{id}, got ${[...apiTargets]}`);
    assert.ok(apiTargets.has('api-post-api-v1-orders-search'), `Missing POST /api/v1/orders/search, got ${[...apiTargets]}`);
    assert.ok(apiTargets.has('api-delete-api-v1-orders-param-id'), `Missing DELETE /api/v1/orders/{id}, got ${[...apiTargets]}`);
    assert.ok(apiTargets.has('api-put-status-refresh'), `Missing PUT /status/refresh, got ${[...apiTargets]}`);

    for (const rel of exposes) {
      assert.equal(rel.relationshipState, 'CONFIRMED');
      assert.ok((rel.sourceEvidence?.line || 0) > 0, `Expected line on EXPOSES ${rel.target}`);
      assert.ok(rel.sourceEvidence?.symbol, `Expected symbol on EXPOSES ${rel.target}`);
    }
    return `${exposes.length} canonical EXPOSES endpoints with CONFIRMED state and line evidence`;
  });

  // SB-02: @Component, @ConfigurationProperties, @Configuration, @Bean
  await runCase(results, 'SB-02', '@Component, @ConfigurationProperties, @Configuration & @Bean factory resolution', () => {
    const res = analyzeJavaMavenCodebase([
      {
        path: 'src/main/java/com/acme/pay/PaymentGateway.java',
        content: `package com.acme.pay;
public interface PaymentGateway { void charge(); }
`,
      },
      {
        path: 'src/main/java/com/acme/pay/StripeGateway.java',
        content: `package com.acme.pay;
public class StripeGateway implements PaymentGateway {
    public void charge() {}
}
`,
      },
      {
        path: 'src/main/java/com/acme/config/PaymentProperties.java',
        content: `package com.acme.config;
import org.springframework.stereotype.Component;
import org.springframework.boot.context.properties.ConfigurationProperties;

@Component
@ConfigurationProperties(prefix = "acme.payment")
public class PaymentProperties {
    private String mode;
}
`,
      },
      {
        path: 'src/main/java/com/acme/config/AppConfig.java',
        content: `package com.acme.config;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Bean;
import com.acme.pay.PaymentGateway;
import com.acme.pay.StripeGateway;

@Configuration
public class AppConfig {
    @Bean
    public PaymentGateway paymentGateway(PaymentProperties props) {
        return new StripeGateway();
    }
}
`,
      },
      {
        path: 'src/main/java/com/acme/audit/AuditHelper.java',
        content: `package com.acme.audit;
import org.springframework.stereotype.Component;

@Component
public class AuditHelper {
    public void record() {}
}
`,
      },
      {
        path: 'src/main/java/com/acme/service/CheckoutService.java',
        content: `package com.acme.service;
import org.springframework.stereotype.Service;
import com.acme.pay.PaymentGateway;
import com.acme.audit.AuditHelper;

@Service
public class CheckoutService {
    private final PaymentGateway paymentGateway;
    private final AuditHelper auditHelper;

    public CheckoutService(PaymentGateway paymentGateway, AuditHelper auditHelper) {
        this.paymentGateway = paymentGateway;
        this.auditHelper = auditHelper;
    }
}
`,
      },
    ]);

    const appConfig = res.entities.find((e) => e.name === 'AppConfig');
    const propsEntity = res.entities.find((e) => e.name === 'PaymentProperties');
    const auditEntity = res.entities.find((e) => e.name === 'AuditHelper');
    assert.ok(appConfig && appConfig.type === 'Module' && appConfig.metadata?.role === 'config');
    assert.equal(classifyComponent(appConfig).component_category, 'CONFIG_ARTIFACT');
    assert.ok(propsEntity && propsEntity.type === 'Module' && propsEntity.metadata?.role === 'config');
    assert.equal(classifyComponent(propsEntity).component_category, 'CONFIG_ARTIFACT');
    assert.ok(auditEntity && auditEntity.type === 'Service');

    const beanReturnUse = res.relationships.find(
      (r) => r.source === 'appconfig' && r.target === 'stripe-gateway'.replace('-', '') && r.type === 'USES'
    ) || res.relationships.find(
      (r) => r.source === 'appconfig' && r.target === 'stripegateway' && r.type === 'USES'
    );
    assert.ok(beanReturnUse, 'Expected AppConfig -[USES]-> StripeGateway via @Bean factory');

    const beanParamUse = res.relationships.find(
      (r) => r.source === 'appconfig' && r.target === 'paymentproperties' && r.type === 'USES'
    );
    assert.ok(beanParamUse, 'Expected AppConfig -[USES]-> PaymentProperties via @Bean parameter');

    const checkoutToStripe = res.relationships.find(
      (r) => r.source === 'checkoutservice' && r.target === 'stripegateway' && r.type === 'USES'
    );
    assert.ok(checkoutToStripe, 'Expected CheckoutService -> StripeGateway resolved through @Bean factory');
    assert.equal(checkoutToStripe.relationshipState, 'CONFIRMED');

    const checkoutToAudit = res.relationships.find(
      (r) => r.source === 'checkoutservice' && r.target === 'audithelper' && r.type === 'USES'
    );
    assert.ok(checkoutToAudit && checkoutToAudit.relationshipState === 'CONFIRMED');

    return 'Config artifacts separated, @Bean factory & @Component DI resolved cleanly';
  });

  // SB-03: Constructor, Field (@Autowired/@Inject/@Resource/@Qualifier), Setter, Lombok, & Ambiguous DI
  await runCase(results, 'SB-03', 'Constructor, Field (@Qualifier/@Resource/@Inject), Setter, Lombok & Ambiguous DI', () => {
    const res = analyzeJavaMavenCodebase([
      {
        path: 'src/main/java/com/acme/di/Notifier.java',
        content: `package com.acme.di;
public interface Notifier { void send(); }
`,
      },
      {
        path: 'src/main/java/com/acme/di/EmailNotifier.java',
        content: `package com.acme.di;
import org.springframework.stereotype.Service;
@Service("emailNotifier")
public class EmailNotifier implements Notifier { public void send() {} }
`,
      },
      {
        path: 'src/main/java/com/acme/di/SmsNotifier.java',
        content: `package com.acme.di;
import org.springframework.stereotype.Service;
@Service("smsNotifier")
public class SmsNotifier implements Notifier { public void send() {} }
`,
      },
      {
        path: 'src/main/java/com/acme/di/MetricsRecorder.java',
        content: `package com.acme.di;
import org.springframework.stereotype.Component;
@Component
public class MetricsRecorder {}
`,
      },
      {
        path: 'src/main/java/com/acme/di/InvoiceStore.java',
        content: `package com.acme.di;
import org.springframework.stereotype.Repository;
@Repository
public class InvoiceStore {}
`,
      },
      {
        path: 'src/main/java/com/acme/di/PolicyEngine.java',
        content: `package com.acme.di;
import org.springframework.stereotype.Service;
@Service
public class PolicyEngine {}
`,
      },
      {
        path: 'src/main/java/com/acme/di/SetterTarget.java',
        content: `package com.acme.di;
import org.springframework.stereotype.Service;
@Service
public class SetterTarget {}
`,
      },
      {
        path: 'src/main/java/com/acme/di/BillingService.java',
        content: `package com.acme.di;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Service;
import jakarta.annotation.Resource;

@Service
@RequiredArgsConstructor
public class BillingService {
    private final MetricsRecorder metricsRecorder; // Lombok constructor DI

    @Autowired
    @Qualifier("smsNotifier")
    private Notifier qualifiedNotifier;

    @Resource
    private InvoiceStore invoiceStore;

    private SetterTarget setterTarget;

    @Autowired
    public void setSetterTarget(SetterTarget setterTarget) {
        this.setterTarget = setterTarget;
    }
}
`,
      },
      {
        path: 'src/main/java/com/acme/di/CtorOnlyService.java',
        content: `package com.acme.di;
import org.springframework.stereotype.Service;

@Service
public class CtorOnlyService {
    private final PolicyEngine policyEngine;
    private final Notifier ambiguousNotifier;

    public CtorOnlyService(PolicyEngine policyEngine, Notifier ambiguousNotifier) {
        this.policyEngine = policyEngine;
        this.ambiguousNotifier = ambiguousNotifier;
    }
}
`,
      },
    ]);

    const usesFromBilling = res.relationships.filter((r) => r.source === 'billingservice' && r.type === 'USES');
    const billingTargets = new Map(usesFromBilling.map((r) => [r.target, r]));
    assert.ok(billingTargets.has('metricsrecorder'), 'Missing Lombok RequiredArgsConstructor DI edge');
    assert.ok(billingTargets.has('smsnotifier'), 'Missing @Qualifier("smsNotifier") edge');
    assert.ok(!billingTargets.has('emailnotifier'), 'Should NOT resolve non-qualified EmailNotifier');
    assert.ok(billingTargets.has('invoicestore'), 'Missing @Resource field DI edge');
    assert.ok(billingTargets.has('settertarget'), 'Missing @Autowired setter DI edge');

    const ctorToPolicy = res.relationships.find(
      (r) => r.source === 'ctoronlyservice' && r.target === 'policyengine' && r.type === 'USES'
    );
    assert.ok(ctorToPolicy && ctorToPolicy.relationshipState === 'CONFIRMED');

    // Ambiguous Notifier injection in CtorOnlyService must NOT fabricate EmailNotifier/SmsNotifier edges
    assert.ok(
      !res.relationships.some(
        (r) => r.source === 'ctoronlyservice' && (r.target === 'emailnotifier' || r.target === 'smsnotifier')
      ),
      'Ambiguous constructor injection must not pick an arbitrary Notifier bean'
    );
    assert.ok(
      res.unresolvedSymbols.some((u) => /CtorOnlyService\.java$/.test(u.sourceFile) && /ambiguous/i.test(u.reason)),
      'Ambiguous interface injection must be recorded in unresolvedSymbols'
    );

    return 'Field, @Qualifier, @Resource, Lombok, single-ctor, setter DI & ambiguity guards verified';
  });

  // SB-04: JPA Entities & Spring Data Repository relationships
  await runCase(results, 'SB-04', 'JPA entity associations & Spring Data CrudRepository/JpaRepository queries', () => {
    const res = analyzeJavaMavenCodebase([
      {
        path: 'src/main/java/com/acme/domain/Customer.java',
        content: `package com.acme.domain;
import jakarta.persistence.*;
import java.util.List;

@Entity
public class Customer {
    @Id
    private Long id;

    @OneToMany(mappedBy = "customer")
    private List<OrderRecord> orders;
}
`,
      },
      {
        path: 'src/main/java/com/acme/domain/OrderRecord.java',
        content: `package com.acme.domain;
import jakarta.persistence.*;

@Entity
public class OrderRecord {
    @Id
    private Long id;

    @ManyToOne
    private Customer customer;

    @ManyToMany
    private java.util.Set<Tag> tags;
}
`,
      },
      {
        path: 'src/main/java/com/acme/domain/Tag.java',
        content: `package com.acme.domain;
import jakarta.persistence.*;
@Entity
public class Tag { @Id private Long id; }
`,
      },
      {
        path: 'src/main/java/com/acme/repo/CustomerRepo.java',
        content: `package com.acme.repo;
import org.springframework.data.repository.CrudRepository;
import com.acme.domain.Customer;

public interface CustomerRepo extends CrudRepository<Customer, Long> {}
`,
      },
    ]);

    const c2o = res.relationships.find((r) => r.source === 'customer' && r.target === 'orderrecord' && r.type === 'REFERENCES_TYPE');
    const o2c = res.relationships.find((r) => r.source === 'orderrecord' && r.target === 'customer' && r.type === 'REFERENCES_TYPE');
    const o2t = res.relationships.find((r) => r.source === 'orderrecord' && r.target === 'tag' && r.type === 'REFERENCES_TYPE');
    assert.ok(c2o && c2o.relationshipState === 'CONFIRMED', 'Expected Customer @OneToMany OrderRecord');
    assert.ok(o2c && o2c.relationshipState === 'CONFIRMED', 'Expected OrderRecord @ManyToOne Customer');
    assert.ok(o2t && o2t.relationshipState === 'CONFIRMED', 'Expected OrderRecord @ManyToMany Tag');

    const custEntity = res.entities.find((e) => e.name === 'Customer');
    assert.ok(Array.isArray(custEntity?.metadata?.persistenceRelations) && custEntity.metadata.persistenceRelations.length > 0);
    assert.equal(classifyComponent(custEntity!).component_category, 'DATA_MODEL_DTO');

    const repo = res.entities.find((e) => e.name === 'CustomerRepo');
    assert.ok(repo && repo.metadata?.role === 'repository');
    const queriesDb = res.relationships.find((r) => r.source === 'customerrepo' && r.target === 'db-primary' && r.type === 'QUERIES');
    assert.ok(queriesDb, 'Expected CustomerRepo extending CrudRepository -> QUERIES db-primary');

    return 'JPA OneToMany/ManyToOne/ManyToMany and CrudRepository DB query verified';
  });

  // SB-05: @FeignClient (internal CALLS, external CONNECTS_TO, dynamic UNRESOLVED, NO false EXPOSES)
  await runCase(results, 'SB-05', '@FeignClient internal/external/unresolved targets & no false EXPOSES', () => {
    const res = analyzeJavaMavenCodebase([
      {
        path: 'src/main/java/com/acme/inventory/InventoryController.java',
        content: `package com.acme.inventory;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/inventory")
public class InventoryController {
    @GetMapping("/{sku}")
    public String check(@PathVariable String sku) { return sku; }
}
`,
      },
      {
        path: 'src/main/java/com/acme/clients/InventoryFeignClient.java',
        content: `package com.acme.clients;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;

@FeignClient(name = "inventory-service")
public interface InventoryFeignClient {
    @GetMapping("/inventory/{sku}")
    String fetchSku(String sku);
}
`,
      },
      {
        path: 'src/main/java/com/acme/clients/PartnerBillingClient.java',
        content: `package com.acme.clients;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;

@FeignClient(name = "partner-billing", url = "https://billing.partner.example.com/v2")
public interface PartnerBillingClient {
    @PostMapping("/invoices")
    String postInvoice(String payload);
}
`,
      },
      {
        path: 'src/main/java/com/acme/clients/DynamicFeignClient.java',
        content: `package com.acme.clients;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;

@FeignClient(name = "dynamic-client", url = "\${acme.dynamic.url}")
public interface DynamicFeignClient {
    @GetMapping("/ping")
    String ping();
}
`,
      },
    ]);

    // FeignClient methods must NOT produce EXPOSES!
    const feignExposes = res.relationships.filter(
      (r) =>
        r.type === 'EXPOSES' &&
        (r.source === 'inventoryfeignclient' || r.source === 'partnerbillingclient' || r.source === 'dynamicfeignclient')
    );
    assert.equal(feignExposes.length, 0, 'FeignClient interface annotations must never create EXPOSES API endpoints');

    const internalCall = res.relationships.find(
      (r) => r.source === 'inventoryfeignclient' && r.target === 'inventorycontroller' && r.type === 'CALLS'
    );
    assert.ok(internalCall, 'Expected InventoryFeignClient(name="inventory-service") -> InventoryController CALLS');
    assert.equal(internalCall.relationshipState, 'INFERRED');

    const externalConn = res.relationships.find(
      (r) => r.source === 'partnerbillingclient' && r.type === 'CONNECTS_TO'
    );
    assert.ok(externalConn && externalConn.relationshipState === 'CONFIRMED', 'Expected literal Feign url -> CONNECTS_TO CONFIRMED');

    assert.ok(
      res.unresolvedSymbols.some((u) => /DynamicFeignClient\.java$/.test(u.sourceFile)),
      'Expected DynamicFeignClient unresolved placeholder url to be tracked'
    );

    return 'Feign internal/external/unresolved & zero false EXPOSES verified';
  });

  // SB-06: RestTemplate & WebClient HTTP outbound dependencies
  await runCase(results, 'SB-06', 'RestTemplate & WebClient literal, property-inferred, and dynamic unresolved URLs', () => {
    const res = analyzeJavaMavenCodebase([
      {
        path: 'src/main/resources/application.yml',
        content: `clients:
  shipping:
    url: https://shipping.external.io/api
`,
      },
      {
        path: 'src/main/java/com/acme/catalog/CatalogController.java',
        content: `package com.acme.catalog;
import org.springframework.web.bind.annotation.*;
@RestController
@RequestMapping("/catalog")
public class CatalogController {
    @GetMapping("/items")
    public String list() { return "[]"; }
}
`,
      },
      {
        path: 'src/main/java/com/acme/orders/OrderDispatchService.java',
        content: `package com.acme.orders;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.reactive.function.client.WebClient;

@Service
public class OrderDispatchService {
    private static final String SHIPPING_PROP = "\${clients.shipping.url}";
    private final RestTemplate restTemplate;
    private final WebClient webClient;

    public OrderDispatchService(RestTemplate restTemplate, WebClient webClient) {
        this.restTemplate = restTemplate;
        this.webClient = webClient;
    }

    public void dispatch(String runtimeEndpoint) {
        restTemplate.getForObject("http://catalog-service/catalog/items", String.class);
        webClient.post().uri("https://fraud.vendor.net/score").retrieve();
        restTemplate.postForEntity(SHIPPING_PROP, "pkg", String.class);
        webClient.get().uri(runtimeEndpoint).retrieve();
    }
}
`,
      },
    ]);

    const internalHttp = res.relationships.find(
      (r) => r.source === 'orderdispatchservice' && r.target === 'catalogcontroller' && r.type === 'CALLS'
    );
    assert.ok(internalHttp && internalHttp.relationshipState === 'CONFIRMED', 'Expected RestTemplate internal service CALLS');

    const fraudExt = res.relationships.find(
      (r) => r.source === 'orderdispatchservice' && r.type === 'CONNECTS_TO' && /fraud/i.test(r.target)
    );
    assert.ok(fraudExt && fraudExt.relationshipState === 'CONFIRMED', 'Expected WebClient external HTTPS CONNECTS_TO');

    const shippingExt = res.relationships.find(
      (r) => r.source === 'orderdispatchservice' && r.type === 'CONNECTS_TO' && /shipping/i.test(r.target)
    );
    assert.ok(shippingExt && shippingExt.relationshipState === 'INFERRED', 'Expected application.yml URL resolution -> INFERRED');

    assert.ok(
      res.unresolvedSymbols.some((u) => /OrderDispatchService\.java$/.test(u.sourceFile) && /runtimeEndpoint/i.test(u.symbol)),
      'Expected dynamic runtimeEndpoint in WebClient.uri to be recorded as unresolved'
    );

    return 'RestTemplate/WebClient internal, external, config-inferred & dynamic unresolved verified';
  });

  // SB-07: KafkaTemplate & @KafkaListener
  await runCase(results, 'SB-07', 'KafkaTemplate.send (PUBLISHES) & @KafkaListener (SUBSCRIBES) + property/dynamic handling', () => {
    const res = analyzeJavaMavenCodebase([
      {
        path: 'src/main/resources/application.properties',
        content: `topics.payments=payment.settled.v1\n`,
      },
      {
        path: 'src/main/java/com/acme/events/OrderEventProducer.java',
        content: `package com.acme.events;
import org.springframework.stereotype.Service;
import org.springframework.kafka.core.KafkaTemplate;

@Service
public class OrderEventProducer {
    private static final String TOPIC_CREATED = "order.created.v1";
    private final KafkaTemplate<String, String> kafkaTemplate;

    public OrderEventProducer(KafkaTemplate<String, String> kafkaTemplate) {
        this.kafkaTemplate = kafkaTemplate;
    }

    public void emitCreated(String payload, String dynamicTopic) {
        kafkaTemplate.send(TOPIC_CREATED, payload);
        kafkaTemplate.send("\${topics.payments}", payload);
        kafkaTemplate.send(dynamicTopic, payload);
    }
}
`,
      },
      {
        path: 'src/main/java/com/acme/events/OrderEventConsumer.java',
        content: `package com.acme.events;
import org.springframework.stereotype.Service;
import org.springframework.kafka.annotation.KafkaListener;

@Service
public class OrderEventConsumer {
    @KafkaListener(
        topics = {"order.created.v1", "\${topics.payments}"},
        groupId = "order-workers"
    )
    public void onMessage(String payload) {}
}
`,
      },
    ]);

    const pubCreated = res.relationships.find(
      (r) => r.source === 'ordereventproducer' && r.target === 'kafka-topic-order-created-v1' && r.type === 'PUBLISHES'
    );
    const pubPayments = res.relationships.find(
      (r) => r.source === 'ordereventproducer' && r.target === 'kafka-topic-payment-settled-v1' && r.type === 'PUBLISHES'
    );
    assert.ok(pubCreated && pubCreated.relationshipState === 'CONFIRMED');
    assert.ok(pubPayments && pubPayments.relationshipState === 'INFERRED');

    const subCreated = res.relationships.find(
      (r) => r.source === 'kafka-topic-order-created-v1' && r.target === 'ordereventconsumer' && r.type === 'SUBSCRIBES'
    );
    const subPayments = res.relationships.find(
      (r) => r.source === 'kafka-topic-payment-settled-v1' && r.target === 'ordereventconsumer' && r.type === 'SUBSCRIBES'
    );
    assert.ok(subCreated && subCreated.relationshipState === 'CONFIRMED');
    assert.ok(subPayments && subPayments.relationshipState === 'INFERRED');

    assert.ok(
      res.unresolvedSymbols.some((u) => /OrderEventProducer\.java$/.test(u.sourceFile) && /dynamicTopic/.test(u.symbol)),
      'Dynamic Kafka topic must be tracked in unresolvedSymbols without creating fake topic node'
    );

    const topicEntity = res.entities.find((e) => e.id === 'kafka-topic-order-created-v1');
    assert.ok(topicEntity && topicEntity.type === 'Module' && topicEntity.metadata?.role === 'messaging_channel');

    return 'Kafka PUBLISHES/SUBSCRIBES directions, property placeholders & dynamic guard verified';
  });

  // SB-08: Malformed & Incomplete Java / Spring Boot resilience
  await runCase(results, 'SB-08', 'Malformed & incomplete Java / Spring Boot files handled without crash or fabricated edges', () => {
    const res = analyzeJavaMavenCodebase([
      {
        path: 'src/main/java/com/acme/broken/BrokenController.java',
        content: `package com.acme.broken;
import org.springframework.web.bind.annotation.*;
import org.springframework.beans.factory.annotation.Autowired;

@RestController
@RequestMapping("/broken"
public class BrokenController {
    @Autowired
    private MissingService missingService;

    @GetMapping("/ok")
    public void ok( {
        kafkaTemplate.send(unresolvedVar, "x");
`,
      },
      {
        path: 'src/main/java/com/acme/broken/EmptyFile.java',
        content: ``,
      },
    ]);

    assert.ok(Array.isArray(res.entities));
    assert.ok(Array.isArray(res.relationships));
    assert.ok(!res.relationships.some((r) => r.target === 'missingservice'), 'Must not fabricate entity for missing service');
    return `Resiliently parsed with ${res.entities.length} entities, ${res.relationships.length} rels, 0 crashes`;
  });

  // SB-09: Integration with codebaseAnalyzer + architectureReconstructor + CurdJavaDemo.zip
  await runCase(results, 'SB-09', 'Full IR integration via codebaseAnalyzer & real CurdJavaDemo.zip Spring Boot repo', async () => {
    const files = [
      {
        path: 'pom.xml',
        content: `<project><groupId>com.acme</groupId><artifactId>demo</artifactId><version>1.0.0</version></project>`,
      },
      {
        path: 'src/main/java/com/acme/DemoController.java',
        content: `package com.acme;
import org.springframework.web.bind.annotation.*;
import org.springframework.beans.factory.annotation.Autowired;
@RestController
@RequestMapping("/items")
public class DemoController {
    @Autowired private DemoService demoService;
    @GetMapping("/{id}") public String get(@PathVariable String id) { return demoService.find(id); }
}
`,
      },
      {
        path: 'src/main/java/com/acme/DemoService.java',
        content: `package com.acme;
import org.springframework.stereotype.Service;
@Service
public class DemoService {
    public String find(String id) { return id; }
}
`,
      },
    ];
    const cbRes = await analyzeCodebaseFiles(files);
    const ir = reconstructArchitecture({
      systemName: 'spring-synthetic',
      version: '1.0.0',
      inputType: 'zip',
      entities: cbRes.entities,
      relationships: cbRes.relationships,
      inventory: cbRes.inventory,
    });
    const usesRel = ir.relationships.find((r) => r.source === 'democontroller' && r.target === 'demoservice' && r.type === 'USES');
    assert.ok(usesRel, 'Expected IR relationship DemoController -[USES]-> DemoService');
    assert.equal(usesRel.relationshipState, 'CONFIRMED');
    assert.ok(usesRel.sourceEvidence?.file?.endsWith('DemoController.java'));
    assert.ok((usesRel.sourceEvidence?.line || 0) > 0);

    const curdPath = path.resolve(process.cwd(), 'testing files/CurdJavaDemo.zip');
    assert.ok(fs.existsSync(curdPath), `Missing real Spring Boot test ZIP: ${curdPath}`);
    const zipBytes = fs.readFileSync(curdPath);
    const curdAnalysis = await analyzeCodebaseZip(zipBytes);
    const curdIr = reconstructArchitecture({
      systemName: 'CurdJavaDemo',
      version: '1.0.0',
      inputType: 'zip',
      entities: curdAnalysis.entities,
      relationships: curdAnalysis.relationships,
      inventory: curdAnalysis.inventory,
    });

    assert.equal(curdIr.entities.length, 13, `Expected 13 entities on CurdJavaDemo, got ${curdIr.entities.length}`);
    assert.equal(curdIr.relationships.length, 18, `Expected 18 relationships on CurdJavaDemo, got ${curdIr.relationships.length}`);
    assert.ok(
      curdIr.relationships.every((r) => r.relationshipState === 'CONFIRMED' || r.relationshipState === 'INFERRED'),
      'Expected CurdJavaDemo relationships to preserve relationshipState'
    );
    const ctrlEntity = curdIr.entities.find((e) => e.name === 'StudentController');
    assert.equal(ctrlEntity?.metadata?.framework, 'Spring Boot');
    return `Synthetic IR + CurdJavaDemo.zip (${curdIr.entities.length} entities, ${curdIr.relationships.length} rels, framework=Spring Boot) verified`;
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log('\n===================================================================');
  console.log(`PHASE 2 SPRING BOOT TEST SUMMARY: ${passed}/${results.length} PASSED, ${failed} FAILED`);
  console.log('===================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal test failure:', err);
  process.exit(1);
});
